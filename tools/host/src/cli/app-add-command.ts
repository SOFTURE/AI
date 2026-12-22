import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_ROOT, buildAppVars } from "../ansible/index.js";
import { ENVIRONMENT, findRequiredNames, listVariableNames, readRepositoryFile } from "../github/index.js";
import { findApp, loadInventory, type InventoryApp } from "../inventory/index.js";
import { formatKnownHosts, generateDeployKey, getFingerprint, readHostKeys, type DeployKey } from "../ssh/index.js";
import { checkOnboarding, readServerFacts } from "../survey/index.js";
import { runPlaybook } from "./ansible-step.js";
import { runCloudflareStep } from "./cloudflare-step.js";
import { resolvePath, say, type HostDeps } from "./context.js";
import { fail } from "./failure.js";
import { planSecrets, prepareEnvironment, writeSecrets } from "./github-step.js";
import type { CliIo } from "./io.js";
import { readFlags, requireFlag } from "./options.js";
import { DEPLOY_JSON_PATH, mergeBypassPaths, readPublicPaths } from "./public-paths.js";

/** Where `softure-deploy init` puts the server script and the production compose file of an app. */
export const DEPLOY_SCRIPT_PATH = "docker/server/deploy.sh";
export const COMPOSE_PATH = "docker/prod/docker-compose.yml";

/** Stands in for the key a real run would issue, so check mode reports the key line it would write. */
const DRY_RUN_KEY = `ssh-ed25519 ${"A".repeat(68)} dry-run`;

/**
 * The app with its deploy.json's publicPaths (default branch) added to access.bypassPaths, each difference between
 * the two lists said once (issue #1435). Only for an app behind Access; a deploy.json that cannot be read is named and
 * the inventory list stays as it is.
 */
async function withPublicPaths(io: CliIo, deps: HostDeps, app: InventoryApp): Promise<InventoryApp> {
  if (!app.access.enabled) return app;
  const result = readPublicPaths(await readRepositoryFile(deps.runner, app.repo, DEPLOY_JSON_PATH));
  if (!result.ok) {
    say(io, "access", `warning: ${result.problem}; bypassing only the inventory's bypassPaths`);
    return app;
  }
  if (result.paths === null) {
    say(io, "access", `${app.repo} has no publicPaths in ${DEPLOY_JSON_PATH}; bypassing only the inventory's bypassPaths`);
    return app;
  }
  const merged = mergeBypassPaths(app, result.paths);
  for (const path of merged.added) say(io, "access", `bypass ${path}: public in ${DEPLOY_JSON_PATH}`);
  for (const path of merged.notPublic) {
    say(io, "access", `warning: bypassPaths lists ${path}, which ${DEPLOY_JSON_PATH} publicPaths does not; add it there if it must answer without a login`);
  }
  return merged.app;
}

/**
 * `softure-host app add`: onboards one app of the inventory, in order: the GitHub Environment (before anything reads
 * its secrets), the server (folder, first deploy.sh, release key line), the GitHub secrets, Cloudflare. Idempotent;
 * `--check` changes nothing anywhere. A preflight reads the server and the app's compose file first and stops before any
 * change when the inventory contradicts them. A deploy key is issued when GitHub has none, or with `--rotate-key`.
 */
export async function runAppAdd(args: string[], io: CliIo, deps: HostDeps): Promise<void> {
  const flags = readFlags("app add", args, {
    inventory: { type: "string" },
    app: { type: "string" },
    check: { type: "boolean", default: false },
    "rotate-key": { type: "boolean", default: false },
    "repository-secrets": { type: "boolean", default: false },
  });
  const inventory = await loadInventory(resolvePath(io, requireFlag("app add", "inventory", flags.inventory)));
  const app = findApp(inventory, requireFlag("app add", "app", flags.app));
  const { check } = flags;
  // Repository secrets for a repository that cannot have the Environment (a private one on the free plan, #1954).
  const scope = flags["repository-secrets"] ? "repository" : "environment";
  say(io, "app", `${check ? "checking" : "onboarding"} ${app.slug} (${app.repo}, https://${app.host}) on ${inventory.server.host}`);

  // The preflight reads the server and the app before anything changes anywhere (issue #1432).
  const compose = await readRepositoryFile(deps.runner, app.repo, COMPOSE_PATH);
  const facts = await readServerFacts(deps.runner, inventory);
  const preflight = checkOnboarding({ facts, inventory, compose, composePath: COMPOSE_PATH });
  for (const note of preflight.notes) say(io, "preflight", note);
  if (preflight.problems.length > 0) {
    return fail(`app add: stopped before any change:\n${preflight.problems.map((problem) => `- ${problem}`).join("\n")}`);
  }

  const environment = await prepareEnvironment(io, deps, app.repo, { check, scope });
  const existing = environment.secrets;
  const deployScript = await readRepositoryFile(deps.runner, app.repo, DEPLOY_SCRIPT_PATH);
  if (deployScript === null) return fail(`app add: ${app.repo} has no ${DEPLOY_SCRIPT_PATH}; in the app, run npm install --save-dev @softure-ai/deploy, then npx softure-deploy init`);

  const needsKey = flags["rotate-key"] || !existing.has("DEPLOY_SSH_KEY");
  // A dry run issues no key: the playbook's check mode is told one would be written.
  const key: DeployKey | undefined = needsKey && !check ? generateDeployKey(`${app.slug}-release`) : undefined;
  if (needsKey) say(io, "server", `${check ? "would issue" : "issued"} a new release key for ${app.slug}${key === undefined ? "" : ` (${getFingerprint(key.publicKey)})`}`);

  const workDir = await mkdtemp(join(tmpdir(), "softure-host-"));
  try {
    const deployScriptFile = join(workDir, "deploy.sh");
    await writeFile(deployScriptFile, deployScript, { mode: 0o600 });
    const publicKey = key?.publicKey ?? (needsKey ? DRY_RUN_KEY : undefined);
    await runPlaybook(deps, { playbook: "app.yml", vars: buildAppVars(inventory, app, { publicKey, deployScriptFile }), check });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
  say(io, "server", `${APP_ROOT}/${app.slug} ready for ${inventory.server.deployUser}`);

  const hostKeys = await readHostKeys(deps.runner, inventory);
  for (const hostKey of hostKeys) say(io, "server", `host key ${hostKey.type} ${getFingerprint(`${hostKey.type} ${hostKey.key}`)}`);
  const plan = planSecrets({
    inventory,
    app,
    existing,
    knownHosts: formatKnownHosts(inventory.server.host, inventory.server.port, hostKeys),
    privateKey: key?.privateKey,
  });
  await writeSecrets(io, deps, app.repo, plan, { check, scope });

  await runCloudflareStep(io, deps, inventory, await withPublicPaths(io, deps, app), check);

  if (compose !== null) {
    // The release renders .env.prod from secrets and variables alike, so a variable satisfies a name too (#1434).
    const repositoryVariables = await listVariableNames(deps.runner, app.repo, "repository");
    const isSet = (name: string): boolean =>
      existing.has(name) || plan.secrets.has(name) || plan.variables.has(name) || environment.variables.has(name) || repositoryVariables.has(name);
    const missing = findRequiredNames(compose).filter((name) => !isSet(name));
    say(
      io,
      "github",
      missing.length === 0
        ? `every name ${COMPOSE_PATH} requires is set`
        : `still to set by hand (a ${scope === "repository" ? "repository" : ENVIRONMENT} secret, or a repository variable for a value that is not secret): ${missing.join(", ")}`,
    );
  }
  say(io, "app", check ? "check done; nothing was changed" : `done. Next: run ${app.repo}'s release workflow; its deploy.json verify checks the result`);
}
