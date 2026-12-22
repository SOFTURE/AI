import { z } from "zod";
import { fail } from "../cli/failure.js";
import type { CaptureResult, Runner } from "../cli/process.js";

/** The one Environment an app's release workflow deploys from. */
export const ENVIRONMENT = "production";
/** Release tags only: `softure-deploy init`'s release workflow tags `v*`. */
export const TAG_POLICY = "v*";

function isNotFound(result: CaptureResult): boolean {
  return result.status !== 0 && /HTTP 404/.test(result.stderr);
}

function describe(result: CaptureResult): string {
  return result.stderr.trim().split("\n").at(-1) ?? `exit ${result.status}`;
}

async function runGh(runner: Runner, args: string[], what: string, input?: string): Promise<string> {
  const result = await runner.capture("gh", args, input);
  if (result.status !== 0) return fail(`gh: cannot ${what}: ${describe(result)}`);
  return result.stdout;
}

function parseJson<T>(schema: z.ZodType<T>, text: string, what: string): T {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return fail(`gh: ${what} did not answer with JSON`);
  }
  const parsed = schema.safeParse(data);
  return parsed.success ? parsed.data : fail(`gh: ${what} answered in an unexpected shape`);
}

/** Whether the repository has the Environment; a 404 is "no", any other failure stops the command. */
export async function hasEnvironment(runner: Runner, repo: string): Promise<boolean> {
  const result = await runner.capture("gh", ["api", `repos/${repo}/environments/${ENVIRONMENT}`, "--silent"]);
  if (result.status === 0) return true;
  if (isNotFound(result)) return false;
  return fail(`gh: cannot read the ${ENVIRONMENT} environment of ${repo}: ${describe(result)}`);
}

/** Where `app add` keeps the deploy secrets: the `production` Environment, or the repository itself (issue #1954). */
export type SecretScope = "environment" | "repository";

/**
 * Whether the repository can have Environments. GitHub offers them in a private repository only from GitHub Pro /
 * Team up; on the free plan an Environment cannot be created there (issue #1954).
 */
export type EnvironmentSupport =
  | { kind: "available" }
  | { kind: "unavailable"; owner: string; plan: string }
  | { kind: "unknown"; owner: string };

const repositorySchema = z.object({ private: z.boolean(), owner: z.object({ login: z.string(), type: z.string() }) });
const accountSchema = z.object({ login: z.string(), plan: z.object({ name: z.string() }).optional() });

/** The plan of the repository's owner, or undefined when the signed-in operator cannot see it. */
async function readOwnerPlan(runner: Runner, owner: { login: string; type: string }): Promise<string | undefined> {
  // GET /user shows the plan of the signed-in account only; GET /orgs/{org} shows it to the organisation's owners.
  const path = owner.type === "Organization" ? `orgs/${owner.login}` : "user";
  const result = await runner.capture("gh", ["api", path]);
  if (result.status !== 0) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(result.stdout) as unknown;
  } catch {
    return undefined;
  }
  const parsed = accountSchema.safeParse(data);
  if (!parsed.success || parsed.data.login.toLowerCase() !== owner.login.toLowerCase()) return undefined;
  return parsed.data.plan?.name;
}

/** Reads the repository's visibility and, for a private one, its owner's plan. Read-only. */
export async function readEnvironmentSupport(runner: Runner, repo: string): Promise<EnvironmentSupport> {
  const what = `read the repository ${repo}`;
  const repository = parseJson(repositorySchema, await runGh(runner, ["api", `repos/${repo}`], what), what);
  if (!repository.private) return { kind: "available" };
  const owner = repository.owner.login;
  const plan = await readOwnerPlan(runner, repository.owner);
  if (plan === undefined) return { kind: "unknown", owner };
  return plan.toLowerCase() === "free" ? { kind: "unavailable", owner, plan } : { kind: "available" };
}

/** Creates the Environment with custom deployment policies (the tag policy follows). */
export async function createEnvironment(runner: Runner, repo: string): Promise<void> {
  const body = JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } });
  await runGh(runner, ["api", "-X", "PUT", `repos/${repo}/environments/${ENVIRONMENT}`, "--input", "-"], `create the ${ENVIRONMENT} environment of ${repo}`, body);
}

const policiesSchema = z.object({ branch_policies: z.array(z.object({ name: z.string(), type: z.string().optional() })) });

/** Whether the Environment already lets `v*` tags deploy. */
export async function hasTagPolicy(runner: Runner, repo: string): Promise<boolean> {
  const what = `read the deployment policies of ${repo}`;
  const text = await runGh(runner, ["api", `repos/${repo}/environments/${ENVIRONMENT}/deployment-branch-policies`], what);
  const { branch_policies } = parseJson(policiesSchema, text, what);
  return branch_policies.some((policy) => policy.name === TAG_POLICY && policy.type === "tag");
}

export async function addTagPolicy(runner: Runner, repo: string): Promise<void> {
  await runGh(
    runner,
    ["api", "-X", "POST", `repos/${repo}/environments/${ENVIRONMENT}/deployment-branch-policies`, "-f", `name=${TAG_POLICY}`, "-f", "type=tag"],
    `add the ${TAG_POLICY} tag policy to ${repo}`,
  );
}

const secretListSchema = z.array(z.object({ name: z.string() }));

function scopeArgs(scope: SecretScope): string[] {
  return scope === "environment" ? ["--env", ENVIRONMENT] : [];
}

function describeScope(scope: SecretScope): string {
  return scope === "environment" ? ENVIRONMENT : "repository";
}

/** The names of the Environment's (or the repository's) secrets, never their values: GitHub does not return them. */
export async function listSecretNames(runner: Runner, repo: string, scope: SecretScope = "environment"): Promise<Set<string>> {
  const what = `list the ${describeScope(scope)} secrets of ${repo}`;
  const text = await runGh(runner, ["secret", "list", ...scopeArgs(scope), "--repo", repo, "--json", "name"], what);
  return new Set(parseJson(secretListSchema, text, what).map((secret) => secret.name));
}

const variableListSchema = z.array(z.object({ name: z.string() }));

/**
 * The names of the repository's variables, or with `environment` those of the Environment (names only, never values).
 * The release renders `.env.prod` from secrets and variables alike, so either satisfies a name the compose file needs.
 */
export async function listVariableNames(runner: Runner, repo: string, scope: SecretScope): Promise<Set<string>> {
  const what = `list the ${scope === "environment" ? `${ENVIRONMENT} ` : "repository "}variables of ${repo}`;
  const text = await runGh(runner, ["variable", "list", ...scopeArgs(scope), "--repo", repo, "--json", "name"], what);
  return new Set(parseJson(variableListSchema, text, what).map((variable) => variable.name));
}

/** Sets one Environment secret; the value goes to `gh` on stdin, never on its command line. */
export async function setSecret(runner: Runner, repo: string, name: string, value: string): Promise<void> {
  await runGh(runner, ["secret", "set", name, ...scopeArgs("environment"), "--repo", repo], `set the secret ${name} of ${repo}`, value);
}

/** Sets one repository secret (`app add --repository-secrets`, issue #1954); the value goes to `gh` on stdin. */
export async function setRepositorySecret(runner: Runner, repo: string, name: string, value: string): Promise<void> {
  await runGh(runner, ["secret", "set", name, ...scopeArgs("repository"), "--repo", repo], `set the repository secret ${name} of ${repo}`, value);
}

/** Sets one repository variable (not secret: it is printed in workflow logs anyway). */
export async function setVariable(runner: Runner, repo: string, name: string, value: string): Promise<void> {
  await runGh(runner, ["variable", "set", name, "--repo", repo, "--body", value], `set the variable ${name} of ${repo}`);
}

/** A file of the repository's default branch as text, or null when it does not exist. */
export async function readRepositoryFile(runner: Runner, repo: string, path: string): Promise<string | null> {
  const result = await runner.capture("gh", ["api", "-H", "Accept: application/vnd.github.raw", `repos/${repo}/contents/${path}`]);
  if (result.status === 0) return result.stdout;
  if (isNotFound(result)) return null;
  return fail(`gh: cannot read ${path} of ${repo}: ${describe(result)}`);
}
