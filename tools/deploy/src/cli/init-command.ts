import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getHost, parseInitAnswers, toAppName, type InitAnswers } from "../init/answers.js";
import { COMPOSE_FILE, readAppFacts, type AppFacts } from "../init/app-facts.js";
import {
  hasWorker,
  hasWorkerHeartbeat,
  JOBS_HEARTBEAT_VERSION,
  MASTER_WORKFLOWS_REF,
  planInitFiles,
  TEMPLATE_FILES,
  TEMPLATE_VERSIONS,
  writeInitFiles,
} from "../init/generate.js";
import { readReleaseCommit } from "../init/release-commit.js";
import { fail, USAGE_EXIT_CODE } from "./failure.js";
import type { CliIo } from "./io.js";
import { readFlags } from "./options.js";

/** The version of this package, written into the files so the server runs the same CLI. */
function readCliVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

function splitList(text: string | undefined): string[] {
  return (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

const CALLER_WORKFLOWS = [
  ".github/workflows/deploy.yml",
  ".github/workflows/release.yml",
  ".github/workflows/release-notes.yml",
  ".github/workflows/checks.yml",
];

function listNextConfigWarnings(facts: AppFacts, answers: InitAnswers): string[] {
  const isCloudflare = getHost(answers) === "cloudflare";
  if (facts.nextConfigFile === null) {
    return [isCloudflare ? "no next.config found; the OpenNext build expects a Next app" : "no next.config found; the Dockerfile expects a Next standalone build"];
  }
  const warnings: string[] = [];
  if (!isCloudflare && !facts.isStandalone) {
    warnings.push(`${facts.nextConfigFile} does not mention "standalone"; the Dockerfile needs output: "standalone"`);
  }
  if (facts.hasDatabase && facts.usesDatabaseBuild !== true) {
    if (isCloudflare) {
      warnings.push(
        `${facts.nextConfigFile} does not wrap its config with withDatabaseBuild(config, { host: "cloudflare", appDir }) from @softure-ai/db/next-config; a Worker needs pg bundled with its socket and PGlite left out (see "Running on Cloudflare Workers" in the @softure-ai/db README)`,
      );
    } else if (facts.isDbServerExternal === false) {
      warnings.push(
        `${facts.nextConfigFile} does not list "@softure-ai/db" in serverExternalPackages; next build cannot resolve the database driver the app does not install (see serverExternalPackages in the @softure-ai/db README, §2 Installation, or wrap the config with withDatabaseBuild from @softure-ai/db/next-config)`,
      );
    }
  }
  return warnings;
}

/** `@softure-ai/jobs` without `@softure-ai/db`: the worker container is part of the database part. */
function listWorkerWarnings(facts: AppFacts, answers: InitAnswers): string[] {
  if (facts.hasJobs !== true || facts.hasDatabase) return [];
  if (getHost(answers) === "cloudflare") {
    return ["@softure-ai/jobs is a dependency but @softure-ai/db is not; the jobs tick needs the database part, so no Cron Trigger was written"];
  }
  return ["@softure-ai/jobs is a dependency but @softure-ai/db is not; the worker container needs the database part, so none was written"];
}

/** `@softure-ai/observability` on Cloudflare without `@softure-ai/db`: no worker.ts is written to wrap the fetch. */
function listObservabilityWarnings(facts: AppFacts, answers: InitAnswers): string[] {
  if (facts.hasObservability !== true || facts.hasDatabase || getHost(answers) !== "cloudflare") return [];
  return [
    "@softure-ai/observability is a dependency but @softure-ai/db is not, so no worker.ts was written; wrap the Worker's fetch with withObservability from @softure-ai/observability/workers for its spans and logs",
  ];
}

/** A worker whose jobs version has no heartbeat: its health check proves only that the process runs. */
function listWorkerHeartbeatWarnings(facts: AppFacts): string[] {
  if (!hasWorker(facts) || hasWorkerHeartbeat(facts)) return [];
  const version = facts.jobsVersion ?? "of unknown version";
  return [
    `@softure-ai/jobs ${version} has no worker heartbeat; the worker service checks only that its process runs (upgrade to ${JOBS_HEARTBEAT_VERSION} or later and re-run init for a check of its loop)`,
  ];
}

/** A value `deploy.sh` takes from a compose file init keeps, which could not be read there. */
function listComposeWarnings(facts: AppFacts, replacesCompose: boolean): string[] {
  if (!facts.hasDatabase || !facts.compose || replacesCompose) return [];
  const warnings: string[] = [];
  if (facts.compose.postgresMajor === null) {
    warnings.push(
      `${COMPOSE_FILE}: no Postgres major version in the postgres service's image; deploy.sh's tools image carries pg_dump ${TEMPLATE_VERSIONS.postgres}`,
    );
  }
  return warnings;
}

/**
 * The ref the callers' `uses:` name: --workflows-ref when given (`master` only when asked for by name), else the commit
 * of this release's tag stamped into the build, else (a build that is no release) the moving master.
 */
export function resolveWorkflowsRef(options: { flag: string | undefined; releaseCommit: string | null }): string {
  return options.flag ?? options.releaseCommit ?? MASTER_WORKFLOWS_REF;
}

/** Callers that call the moving master; the release tag's commit is the immutable pin. */
function listWorkflowsRefWarnings(options: { written: string[]; workflowsRef: string; cliVersion: string }): string[] {
  if (options.workflowsRef !== MASTER_WORKFLOWS_REF) return [];
  if (!options.written.some((path) => CALLER_WORKFLOWS.includes(path))) return [];
  const tag = `deploy@${options.cliVersion}`;
  return [
    `.github/workflows call SOFTURE/AI's workflows at master; pin the commit of the ${tag} release instead (git ls-remote https://github.com/SOFTURE/AI 'refs/tags/${tag}^{}' prints it) with --workflows-ref=<sha>, or edit their uses: lines`,
  ];
}

/** The caller workflow whose last job writes the deploy's report into the release (issue #1569). */
const DEPLOY_CALLER = ".github/workflows/deploy.yml";

/** The text of a file init kept, or undefined when it cannot be read as one. */
function readKeptFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** A kept deploy caller without the job that calls deploy-report.yml: its releases never get the Deployments table. */
function listReportJobWarnings(options: { dir: string; skipped: string[] }): string[] {
  if (!options.skipped.includes(DEPLOY_CALLER)) return [];
  const text = readKeptFile(join(options.dir, DEPLOY_CALLER));
  // A kept path init cannot read (a dangling link, a folder) is the app's to fix; nothing can be said about its jobs.
  if (text === undefined || text.includes("deploy-report.yml")) return [];
  return [
    `${DEPLOY_CALLER} (kept) has no job that calls deploy-report.yml, so releases get no Deployments table; add the report job of examples/deploy.yml, or regenerate the file with --force`,
  ];
}

/** A second stack on a server (`--edge`, or `--tunnel` next to another app): its Postgres takes the first one's loopback port. */
function listEdgeWarnings(facts: AppFacts, answers: InitAnswers): string[] {
  if ((answers.edge === undefined && answers.tunnel !== true) || !facts.hasDatabase) return [];
  return [
    `${COMPOSE_FILE} publishes Postgres on 127.0.0.1:5432, which another stack on this server may hold already; change the host port, or drop it and set database.access to compose-exec in deploy.json`,
  ];
}

/** What init cannot do itself for `--cdn=cloudflare`: root's one-time install and the origin probe's address. */
function listCdnSteps(answers: InitAnswers): string[] {
  if (answers.cdn !== "cloudflare") return [];
  return [
    `as root on the server, install docker/server/cloudflare-only.sh and its two units (the steps are in its header); the firewall lets only Cloudflare reach ports 80 and 443`,
    `set the DEPLOY_ORIGIN_IP secret to the server's own address, so verify checks that a direct connection gets no answer`,
  ];
}

/** What init cannot do itself for `--edge`: the edge proof's secret and the app's resolver (issue #1329). */
function listEdgeSteps(answers: InitAnswers): string[] {
  if (answers.edge === undefined) return [];
  return [
    "set the EDGE_PROOF_SECRET secret (the production environment) to a random value, e.g. openssl rand -hex 32: the router sets it on X-Softure-Edge-Proof",
    "wrap the app's client-IP resolver: security({ clientIp: edgeProofIp({ resolver: cloudflareIp(), secret: process.env.EDGE_PROOF_SECRET }) }) from @softure-ai/security, so containers on the shared network cannot pick their own address",
  ];
}

/** What init cannot do itself for `--tunnel`: the tunnel in Cloudflare, its token, and the headers Traefik sent. */
function listTunnelSteps(answers: InitAnswers): string[] {
  if (answers.tunnel !== true) return [];
  return [
    `in Cloudflare Zero Trust, create a remotely managed tunnel and give it the public hostname ${answers.domain} with the service http://app:3000`,
    "set the CLOUDFLARE_TUNNEL_TOKEN secret (the production environment) to the tunnel's token",
    "send the security headers from the app (HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy): no Traefik adds them; the README's Cloudflare Tunnel section has a next.config snippet",
  ];
}

/** The worker flags, which need the worker part (`@softure-ai/jobs` and `@softure-ai/db`). */
const WORKER_FLAGS = [
  ["workerDockerfile", "--worker-dockerfile"],
  ["workerCpus", "--worker-cpus"],
  ["workerMemory", "--worker-memory"],
  ["workerTmpfs", "--worker-tmpfs"],
] as const;

/** What the worker flags cannot do: configure a worker init does not write, or write over another file of init. */
function listWorkerFlagProblems(facts: AppFacts, answers: InitAnswers): string[] {
  const problems: string[] = [];
  if (!hasWorker(facts)) {
    for (const [key, flag] of WORKER_FLAGS) {
      if (answers[key] !== undefined) problems.push(`${flag} configures the worker service, which needs @softure-ai/jobs and @softure-ai/db`);
    }
  }
  const dockerfile = answers.workerDockerfile;
  if (dockerfile !== undefined && TEMPLATE_FILES.some((file) => file.target === dockerfile)) {
    problems.push(`--worker-dockerfile ${dockerfile} is a file init writes itself; name a file of its own, such as docker/worker.Dockerfile`);
  }
  return problems;
}

/** What init cannot do itself for `--host=cloudflare`: the Cloudflare side, the environment's secrets and the app's config. */
function listCloudflareSteps(facts: AppFacts, answers: InitAnswers): string[] {
  if (getHost(answers) !== "cloudflare") return [];
  // The deploy action runs them with `npx --no-install`: a tool the app lacks fails the deploy instead of being fetched.
  const tools = facts.hasDatabase ? "@opennextjs/cloudflare, wrangler and tsx" : "@opennextjs/cloudflare and wrangler";
  const steps = [
    `add ${tools} to devDependencies, and platform: { host: "cloudflare" } to softure.config`,
    "set the CLOUDFLARE_API_TOKEN secret (the production environment; Workers Scripts edit, and Workers Routes edit on the zone) and the CLOUDFLARE_ACCOUNT_ID variable",
  ];
  if (facts.hasDatabase && answers.hyperdriveId === undefined) {
    steps.push(
      `create the Hyperdrive configuration (npx wrangler hyperdrive create ${answers.name} --connection-string=<postgres URL of the app role>) and put its id into wrangler.jsonc, or re-run init with --hyperdrive-id`,
    );
  }
  if (facts.hasDatabase) steps.push("set the MIGRATE_DATABASE_URL secret (production) to the direct Postgres URL of the migrator role; only the runner uses it");
  if (answers.env.length > 0) steps.push(`set the secrets ${answers.env.join(", ")} (production); the deploy uploads them with the Worker`);
  if (facts.hasDatabase) {
    steps.push(
      "for the nightly off-site backup (backup.yml), set the variables BACKUP_S3_ENDPOINT, BACKUP_S3_REGION, BACKUP_S3_BUCKET, BACKUP_S3_PREFIX, BACKUP_AGE_RECIPIENT and the write-only token's secrets BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY (production); without BACKUP_S3_BUCKET it records not_configured",
      "for the weekly restore check (backup-verify.yml), create the backup-verify environment with the same BACKUP_S3_* variables, the read-only token's secrets BACKUP_S3_READ_ACCESS_KEY_ID, BACKUP_S3_READ_SECRET_ACCESS_KEY and the age private key BACKUP_AGE_IDENTITY",
    );
  }
  steps.push("turn on HSTS for the zone in Cloudflare (SSL/TLS, Edge Certificates), or send it from the app: deploy.json checks the header");
  return steps;
}

/** What init cannot do itself for `--worker-dockerfile`: the base image with the worker's tools. */
function listWorkerImageSteps(facts: AppFacts, answers: InitAnswers): string[] {
  if (!hasWorker(facts) || answers.workerDockerfile === undefined) return [];
  return [
    `set WORKER_BASE_IMAGE in ${answers.workerDockerfile} (or as a build argument) to the image with the worker's tools, e.g. one built from @softure-ai/marketing-kit's docker/footage-worker.Dockerfile; the default node:22-trixie-slim has none`,
  ];
}

/**
 * `softure-deploy init --domain=<host> --image=<registry/name> […]`: writes the app's deploy files once. An existing
 * file is kept and named unless `--force`.
 */
export function runInit(args: string[], io: CliIo): void {
  const flags = readFlags("init", args, {
    domain: { type: "string" },
    image: { type: "string" },
    dir: { type: "string", default: "." },
    name: { type: "string" },
    paths: { type: "string", default: "/" },
    www: { type: "boolean", default: false },
    "acme-email": { type: "string" },
    env: { type: "string" },
    tables: { type: "string" },
    "workflows-ref": { type: "string" },
    cdn: { type: "string" },
    "report-role": { type: "string" },
    edge: { type: "string" },
    tunnel: { type: "boolean", default: false },
    "worker-dockerfile": { type: "string" },
    "data-volume": { type: "string" },
    "worker-cpus": { type: "string" },
    "worker-memory": { type: "string" },
    "worker-tmpfs": { type: "string" },
    host: { type: "string" },
    "hyperdrive-id": { type: "string" },
    "placement-region": { type: "string" },
    public: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
  });
  const required = flags.host === "cloudflare" ? (["domain"] as const) : (["domain", "image"] as const);
  const missing = required.filter((name) => flags[name] === undefined);
  if (missing.length > 0) {
    fail(`init: missing ${missing.map((name) => `--${name}`).join(" and ")}.`, USAGE_EXIT_CODE);
  }
  const dir = resolve(io.cwd, flags.dir);
  const factsResult = readAppFacts(dir);
  if (!factsResult.ok) fail(`init: ${factsResult.problem}.`);
  const { facts } = factsResult;
  const answersResult = parseInitAnswers({
    domain: flags.domain,
    image: flags.image,
    name: flags.name ?? toAppName(facts.packageName),
    paths: splitList(flags.paths),
    www: flags.www,
    acmeEmail: flags["acme-email"],
    env: splitList(flags.env),
    tables: splitList(flags.tables),
    workflowsRef: flags["workflows-ref"],
    cdn: flags.cdn,
    reportRole: flags["report-role"],
    edge: flags.edge,
    tunnel: flags.tunnel,
    workerDockerfile: flags["worker-dockerfile"],
    dataVolume: flags["data-volume"],
    workerCpus: flags["worker-cpus"],
    workerMemory: flags["worker-memory"],
    workerTmpfs: flags["worker-tmpfs"],
    host: flags.host,
    hyperdriveId: flags["hyperdrive-id"],
    placementRegion: flags["placement-region"],
    public: flags.public,
  });
  if (!answersResult.ok) fail(`init: nothing written; ${answersResult.problems.join("; ")}.`);
  const workerProblems = listWorkerFlagProblems(facts, answersResult.answers);
  if (workerProblems.length > 0) fail(`init: nothing written; ${workerProblems.join("; ")}.`);
  const cliVersion = readCliVersion();
  const workflowsRef = resolveWorkflowsRef({
    flag: answersResult.answers.workflowsRef,
    releaseCommit: readReleaseCommit(cliVersion),
  });
  const answers = { ...answersResult.answers, workflowsRef };
  const isCloudflare = getHost(answers) === "cloudflare";
  const replacesCompose = !isCloudflare && flags.force && Boolean(facts.compose);
  const files = planInitFiles({ answers, facts, cliVersion, replacesCompose });
  const result = writeInitFiles({ dir, files, force: flags.force });
  const warnings = [
    ...listNextConfigWarnings(facts, answersResult.answers),
    ...listWorkerWarnings(facts, answers),
    ...listObservabilityWarnings(facts, answers),
    ...(isCloudflare ? [] : listWorkerHeartbeatWarnings(facts)),
    ...listComposeWarnings(facts, replacesCompose),
    ...listEdgeWarnings(facts, answersResult.answers),
    ...listWorkflowsRefWarnings({ written: result.written, workflowsRef, cliVersion }),
    ...listReportJobWarnings({ dir, skipped: result.skipped }),
  ];
  const lines = [
    ...result.written.map((path) => `wrote   ${path}`),
    ...result.skipped.map((path) => `kept    ${path} (exists; --force overwrites it)`),
    ...warnings.map((warning) => `warning ${warning}`),
    ...listCdnSteps(answersResult.answers).map((step) => `next    ${step}`),
    ...listEdgeSteps(answersResult.answers).map((step) => `next    ${step}`),
    ...listTunnelSteps(answersResult.answers).map((step) => `next    ${step}`),
    ...listWorkerImageSteps(facts, answersResult.answers).map((step) => `next    ${step}`),
    ...listCloudflareSteps(facts, answers).map((step) => `next    ${step}`),
    `init: ${result.written.length} written, ${result.skipped.length} kept${isCloudflare ? ", host cloudflare" : ""}, database part ${facts.hasDatabase ? "on" : "off"} (@softure-ai/db ${facts.hasDatabase ? "found" : "not found"} in package.json)${hasWorker(facts) ? `, ${isCloudflare ? "jobs tick" : "worker part"} on (@softure-ai/jobs found)` : ""}.`,
  ];
  io.stdout(`${lines.join("\n")}\n`);
}
