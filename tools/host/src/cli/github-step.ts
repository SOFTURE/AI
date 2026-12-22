import { randomBytes } from "node:crypto";
import {
  addTagPolicy,
  createEnvironment,
  ENVIRONMENT,
  hasEnvironment,
  hasTagPolicy,
  listSecretNames,
  listVariableNames,
  readEnvironmentSupport,
  setRepositorySecret,
  setSecret,
  setVariable,
  TAG_POLICY,
  type SecretScope,
} from "../github/index.js";
import { fail } from "./failure.js";
import type { Inventory, InventoryApp } from "../inventory/index.js";
import { say, type HostDeps } from "./context.js";
import type { CliIo } from "./io.js";

/** The database passwords `softure-deploy init`'s compose file requires; URL-safe, since they go into URLs. */
export const DATABASE_SECRETS = ["POSTGRES_PASSWORD", "SOFTURE_MIGRATOR_PASSWORD", "SOFTURE_APP_PASSWORD"] as const;

/** The names already under the Environment (never values). */
export interface EnvironmentNames {
  secrets: Set<string>;
  variables: Set<string>;
}

/**
 * Stops before any change when the repository cannot have the Environment: a private repository whose owner is on the
 * GitHub free plan (issue #1954). A plan the operator cannot see is a note, never a stop.
 */
async function requireEnvironmentSupport(io: CliIo, deps: HostDeps, repo: string): Promise<void> {
  const support = await readEnvironmentSupport(deps.runner, repo);
  if (support.kind === "unavailable") {
    return fail(
      `app add: ${repo} is private and ${support.owner} is on the GitHub ${support.plan} plan, which has no Environments for private repositories; ` +
        `stopped before any change. Make the repository public, move ${support.owner} to GitHub Pro or Team, or re-run with --repository-secrets ` +
        `(repository secrets, without the deployment policy "${TAG_POLICY} tags only")`,
    );
  }
  if (support.kind === "unknown") {
    say(io, "github", `note: ${repo} is private and the plan of ${support.owner} cannot be read; Environments need GitHub Pro or Team there (or --repository-secrets)`);
  }
}

/**
 * Makes sure the Environment exists with its tag policy, then lists its secret and variable names. The Environment
 * comes first: listing under one that does not exist is a 404. A dry run creates nothing and, for an Environment that
 * does not exist yet, reads nothing under it. Before creating it, the repository must be able to have one (#1954).
 * With the repository scope there is no Environment: the repository's secret names are listed instead.
 */
export async function prepareEnvironment(io: CliIo, deps: HostDeps, repo: string, options: { check: boolean; scope: SecretScope }): Promise<EnvironmentNames> {
  const { check, scope } = options;
  if (scope === "repository") {
    say(io, "github", `--repository-secrets: the secrets go to the repository, with no ${ENVIRONMENT} environment and no deployment policy (any branch or tag can deploy)`);
    return { secrets: await listSecretNames(deps.runner, repo, "repository"), variables: new Set() };
  }
  const exists = await hasEnvironment(deps.runner, repo);
  if (!exists) {
    await requireEnvironmentSupport(io, deps, repo);
    if (check) {
      say(io, "github", `would create the ${ENVIRONMENT} environment of ${repo} with the tag policy ${TAG_POLICY}`);
      return { secrets: new Set(), variables: new Set() };
    }
    await createEnvironment(deps.runner, repo);
    say(io, "github", `created the ${ENVIRONMENT} environment of ${repo}`);
  }
  if (await hasTagPolicy(deps.runner, repo)) {
    say(io, "github", `${ENVIRONMENT} deploys from ${TAG_POLICY} tags`);
  } else if (check) {
    say(io, "github", `would add the deployment policy: ${TAG_POLICY} tags`);
  } else {
    await addTagPolicy(deps.runner, repo);
    say(io, "github", `added the deployment policy: ${TAG_POLICY} tags`);
  }
  return {
    secrets: await listSecretNames(deps.runner, repo),
    variables: await listVariableNames(deps.runner, repo, "environment"),
  };
}

export interface SecretPlan {
  /** Name → value. Values are only ever handed to `gh` on stdin. */
  secrets: Map<string, string>;
  variables: Map<string, string>;
}

export interface SecretPlanInput {
  inventory: Inventory;
  app: InventoryApp;
  existing: ReadonlySet<string>;
  knownHosts: string;
  /** The new private key, when one was issued. */
  privateKey: string | undefined;
}

/**
 * What `app add` writes: the deploy connection always, the key when new, passwords only when missing; the variables
 * `APP_HOST` and `EDGE_NETWORK`.
 */
export function planSecrets(input: SecretPlanInput): SecretPlan {
  const { inventory, app, existing } = input;
  const secrets = new Map<string, string>([
    ["DEPLOY_SSH_HOST", inventory.server.host],
    ["DEPLOY_SSH_USER", inventory.server.deployUser],
    ["DEPLOY_SSH_KNOWN_HOSTS", input.knownHosts],
  ]);
  if (input.privateKey !== undefined) secrets.set("DEPLOY_SSH_KEY", input.privateKey);
  if (inventory.edge.cdn === "cloudflare" && inventory.server.ipv4 !== undefined) {
    secrets.set("DEPLOY_ORIGIN_IP", inventory.server.ipv4);
  }
  if (app.database) {
    // A new password on an existing database volume locks the app out: only a missing one is generated.
    for (const name of DATABASE_SECRETS) {
      if (!existing.has(name)) secrets.set(name, randomBytes(32).toString("hex"));
    }
  }
  // EDGE_NETWORK: the server's edge network, which `softure-deploy init --edge` reads at deploy time (issue #1429).
  return { secrets, variables: new Map([["APP_HOST", app.host], ["EDGE_NETWORK", inventory.edge.network]]) };
}

/** Writes the plan, or in a dry run prints the names it would write. Never prints a value. */
export async function writeSecrets(io: CliIo, deps: HostDeps, repo: string, plan: SecretPlan, options: { check: boolean; scope: SecretScope }): Promise<void> {
  const names = [...plan.secrets.keys()];
  const variables = [...plan.variables.keys()];
  const variablesText = `the ${variables.length === 1 ? "variable" : "variables"} ${variables.join(", ")}`;
  const where = options.scope === "repository" ? "repository" : ENVIRONMENT;
  if (options.check) {
    say(io, "github", `would set the ${where} secrets ${names.join(", ")} and ${variablesText}`);
    return;
  }
  const set = options.scope === "repository" ? setRepositorySecret : setSecret;
  for (const [name, value] of plan.secrets) await set(deps.runner, repo, name, value);
  for (const [name, value] of plan.variables) await setVariable(deps.runner, repo, name, value);
  say(io, "github", `set the ${where} secrets ${names.join(", ")} and ${variablesText}`);
}
