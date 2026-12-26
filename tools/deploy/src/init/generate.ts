// The files `softure-deploy init` writes: each template rendered with the answers and the app's facts. Planning is
// pure; writing creates new files only, unless forced.
import { chmodSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findRequiredNames } from "../env/required-names.js";
import { DEPLOY_SCHEMA_URL } from "../verify/schema.js";
import { getHost, type InitAnswers } from "./answers.js";
import { COMPOSE_FILE, type AppFacts } from "./app-facts.js";
import { CLOUDFLARE_RANGES } from "./cloudflare.js";
import { IMAGE_PINS } from "./image-pins.js";
import { renderTemplate, type TemplateValues } from "./render-template.js";

/** `templates/` of the package, next to `src/` and `dist/`. */
export const TEMPLATES_DIR = fileURLToPath(new URL("../../templates/", import.meta.url));

/** The role of the app's DATABASE_URL in the compose file init writes. */
export const DEFAULT_APP_ROLE = "softure_app";
/** The role `deploy.sh`'s report reads as unless `reportRole` names another: SELECT only (issue #1876). */
export const DEFAULT_REPORT_ROLE = "softure_report";

/**
 * The moving ref of SOFTURE/AI's workflows: what the callers use when asked for by name, or when the CLI carries no
 * release commit (a build that is no release; init passes a published release's own commit otherwise).
 */
export const MASTER_WORKFLOWS_REF = "master";

/** Pinned versions written into the files; the app bumps them there. */
export const TEMPLATE_VERSIONS = {
  postgres: "16",
  esbuild: "0.28.2",
  /** `@softure-ai/backup`, the off-site copy deploy.sh's maintain runs when BACKUP_S3_BUCKET is set (issue #1210). */
  backup: "0.1.0",
} as const;

/** The managed Postgres's major on Cloudflare: pg_dump and pg_restore of this version read 16 and 17 alike. */
const CLOUDFLARE_POSTGRES_MAJOR = "17";
/** `@softure-ai/backup` on Cloudflare: the first version with `softure-backup run` (a dump without a server). */
const CLOUDFLARE_BACKUP_CLI_VERSION = "0.1.1";

/**
 * The host-only settings of the off-site copy: optional names in the compose file's `x-offsite-backup` block, so
 * `env render` writes them to `.env.prod` when the deploy environment sets them; no container reads them.
 */
export const OFFSITE_BACKUP_ENV_NAMES = [
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_REGION",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_PREFIX",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "BACKUP_AGE_RECIPIENT",
] as const;

const EXECUTABLE_MODE = 0o755;
const FILE_MODE = 0o644;

/** Health route of `@softure-ai/ops`; an app without it is checked on `/`. */
const OPS_HEALTH_PATH = "/api/health";

interface TemplateFile {
  template: string;
  target: string;
  mode: number;
  isIncluded: (facts: AppFacts, answers: InitAnswers) => boolean;
}

const always = (): boolean => true;
const withDatabase = (facts: AppFacts): boolean => facts.hasDatabase;
/** Without `--edge` or `--tunnel` the stack runs its own Traefik, configured by the rules file. */
const withOwnTraefik = (_facts: AppFacts, answers: InitAnswers): boolean => hasOwnTraefik(answers);
const withCloudflare = (_facts: AppFacts, answers: InitAnswers): boolean => answers.cdn === "cloudflare";

/** Whether the stack runs a Traefik of its own: not when it joins another stack's edge or a tunnel publishes it. */
function hasOwnTraefik(answers: InitAnswers): boolean {
  return answers.edge === undefined && answers.tunnel !== true;
}

/** The worker container: `@softure-ai/jobs` needs a database, so it is part of the database part. */
export function hasWorker(facts: AppFacts): boolean {
  return facts.hasDatabase && facts.hasJobs === true;
}

/** Whether the worker service runs an image of its own (`init --worker-dockerfile`), `<image>-worker`. */
function hasWorkerImage(facts: AppFacts, answers: InitAnswers): boolean {
  return hasWorker(facts) && answers.workerDockerfile !== undefined;
}

/** The repository of the worker image: the app image's with `-worker`, tagged like it (issue #948). */
function getWorkerImage(image: string): string {
  return `${image}-worker`;
}

/** The template of the worker image's Dockerfile, written at `--worker-dockerfile` when that file is missing. */
const WORKER_DOCKERFILE_TEMPLATE = "worker.Dockerfile.tmpl";

/** The first `@softure-ai/jobs` version whose worker writes a heartbeat file and answers `--health`. */
export const JOBS_HEARTBEAT_VERSION = "0.1.3";

/** Where the generated `scripts/worker.ts` keeps the worker's heartbeat: writable by the image's user, gone with the container. */
const WORKER_HEALTH_FILE = "/tmp/softure-jobs-worker.alive";

/** Whether `a.b.c` is at least `minimum`; false for a version that does not read. */
function isVersionAtLeast(version: string | null | undefined, minimum: string): boolean {
  const parts = version?.split(".").map(Number) ?? [];
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return false;
  const required = minimum.split(".").map(Number);
  for (const [index, part] of parts.entries()) {
    const floor = required[index] ?? 0;
    if (part !== floor) return part > floor;
  }
  return true;
}

/**
 * The worker's health check asks its loop (`node worker.mjs --health`) when the app's jobs version has the heartbeat;
 * an older or unknown one keeps the check that PID 1 runs, since `--health` would start a second worker there.
 */
export function hasWorkerHeartbeat(facts: AppFacts): boolean {
  return hasWorker(facts) && isVersionAtLeast(facts.jobsVersion, JOBS_HEARTBEAT_VERSION);
}

/** Every file init can write, in the order it reports them. */
export const TEMPLATE_FILES: readonly TemplateFile[] = [
  { template: "Dockerfile.tmpl", target: "Dockerfile", mode: FILE_MODE, isIncluded: always },
  { template: ".dockerignore.tmpl", target: ".dockerignore", mode: FILE_MODE, isIncluded: always },
  { template: "docker/prod/docker-compose.yml.tmpl", target: COMPOSE_FILE, mode: FILE_MODE, isIncluded: always },
  { template: "docker/prod/traefik.yml.tmpl", target: "docker/prod/traefik.yml", mode: FILE_MODE, isIncluded: withOwnTraefik },
  { template: "docker/prod/initdb/01-roles.sql.tmpl", target: "docker/prod/initdb/01-roles.sql", mode: FILE_MODE, isIncluded: withDatabase },
  { template: "docker/prod/hooks/lib.sh.tmpl", target: "docker/prod/hooks/lib.sh", mode: FILE_MODE, isIncluded: always },
  { template: "docker/prod/hooks/cloudflare-ranges.sh.tmpl", target: "docker/prod/hooks/cloudflare-ranges.sh", mode: FILE_MODE, isIncluded: withCloudflare },
  { template: "docker/server/deploy.sh.tmpl", target: "docker/server/deploy.sh", mode: EXECUTABLE_MODE, isIncluded: always },
  { template: "docker/server/cloudflare-only.sh.tmpl", target: "docker/server/cloudflare-only.sh", mode: EXECUTABLE_MODE, isIncluded: withCloudflare },
  { template: "docker/server/cloudflare-only.service.tmpl", target: "docker/server/cloudflare-only.service", mode: FILE_MODE, isIncluded: withCloudflare },
  { template: "docker/server/cloudflare-only.path.tmpl", target: "docker/server/cloudflare-only.path", mode: FILE_MODE, isIncluded: withCloudflare },
  { template: "scripts/migrate.ts.tmpl", target: "scripts/migrate.ts", mode: FILE_MODE, isIncluded: withDatabase },
  { template: "scripts/worker.ts.tmpl", target: "scripts/worker.ts", mode: FILE_MODE, isIncluded: hasWorker },
  { template: ".github/workflows/deploy.yml.tmpl", target: ".github/workflows/deploy.yml", mode: FILE_MODE, isIncluded: always },
  { template: ".github/workflows/release.yml.tmpl", target: ".github/workflows/release.yml", mode: FILE_MODE, isIncluded: always },
  { template: ".github/workflows/release-notes.yml.tmpl", target: ".github/workflows/release-notes.yml", mode: FILE_MODE, isIncluded: always },
  { template: ".github/workflows/checks.yml.tmpl", target: ".github/workflows/checks.yml", mode: FILE_MODE, isIncluded: always },
  { template: "deploy.json.tmpl", target: "deploy.json", mode: FILE_MODE, isIncluded: always },
];

export interface PlannedFile {
  path: string;
  text: string;
  mode: number;
}

export interface PlanInitFilesOptions {
  answers: InitAnswers;
  facts: AppFacts;
  cliVersion: string;
  /** The app's compose file is replaced (`--force`), so its role no longer applies; its Postgres major still does. */
  replacesCompose?: boolean;
  /** Reads a template by its path under `templates/`; tests may pass their own. */
  readTemplate?: (path: string) => string;
}

function readPackagedTemplate(path: string): string {
  return readFileSync(join(TEMPLATES_DIR, path), "utf8");
}

function getHealthPath(facts: AppFacts): string {
  return facts.hasHealthRoute ? OPS_HEALTH_PATH : "/";
}

/** The endpoints `@softure-ai/mcp-access` serves to MCP clients without the user's session (its consent page needs one). */
const MCP_ACCESS_PUBLIC_PATHS = [
  "/api/mcp",
  "/api/oauth/token",
  "/api/oauth/register",
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
];

/** The unsubscribe page and one-click route of `@softure-ai/mailing`, reached from a mail without a login. */
const MAILING_PUBLIC_PATHS = ["/unsubscribe", "/api/mailing/unsubscribe"];

/**
 * The paths that must answer without a login (`deploy.json` `publicPaths`, issue #1435): `/` alone for a public app
 * (`--public`), else what the app's modules serve publicly.
 */
export function listPublicPaths(answers: Pick<InitAnswers, "public">, facts: AppFacts): string[] {
  if (answers.public === true) return ["/"];
  return [
    ...(facts.hasHealthRoute ? [OPS_HEALTH_PATH] : []),
    ...(facts.hasMcpAccess === true ? MCP_ACCESS_PUBLIC_PATHS : []),
    ...(facts.hasMailing === true ? MAILING_PUBLIC_PATHS : []),
  ];
}

/**
 * The verify routes: the health route when the app has one, `/` only for a public app, or `/` when nothing else
 * answers without a login (init warns about that). Verify checks only what is public.
 */
export function listVerifyRoutes(answers: Pick<InitAnswers, "public">, facts: AppFacts): { path: string; contains?: string[]; excludes?: string[] }[] {
  const health = facts.hasHealthRoute ? [{ path: OPS_HEALTH_PATH, contains: ['"status":"ok"'] }] : [];
  const root = { path: "/", excludes: ["Application error"] };
  return answers.public === true || health.length === 0 ? [...health, root] : health;
}

function formatVerifyRouteLines(routes: ReturnType<typeof listVerifyRoutes>): string {
  return routes
    .map((route) => {
      const markers = [
        route.contains === undefined ? null : `"contains": ${JSON.stringify(route.contains)}`,
        route.excludes === undefined ? null : `"excludes": ${JSON.stringify(route.excludes)}`,
      ].filter((marker) => marker !== null);
      return `      { "path": ${JSON.stringify(route.path)}, ${markers.join(", ")} }`;
    })
    .join(",\n");
}

/**
 * The apex rule: the host alone for `/`, else the host and the allowed prefixes, plus what every Next page needs
 * (`/_next/`) and the health route the workflow waits for.
 */
export function buildAppRule(answers: InitAnswers, facts: AppFacts): string {
  const host = `Host(\`${answers.domain}\`)`;
  if (answers.paths.includes("/")) return host;
  const prefixes = [...new Set(["/_next/", getHealthPath(facts), ...answers.paths])].filter((path) => path !== "/");
  const paths = prefixes.map((prefix) => `PathPrefix(\`${prefix}\`)`).join(" || ");
  return `${host} && (Path(\`/\`) || ${paths})`;
}

/**
 * The services deploy.sh's switch starts: the stack's own Traefik, the app (with `migrate` and the tunnel through
 * `depends_on`) and the worker, which no other service depends on.
 */
function getSwitchServices(answers: InitAnswers, facts: AppFacts): string {
  const services = [hasOwnTraefik(answers) ? "traefik" : null, "app", hasWorker(facts) ? "worker" : null];
  return services.filter((service) => service !== null).join(" ");
}

/** The Postgres major of the app's compose file, else the template's. */
function getPostgresVersion(facts: AppFacts): string {
  return facts.compose?.postgresMajor ?? TEMPLATE_VERSIONS.postgres;
}

/** The pinned image of a Postgres major (`postgres:16.16@sha256:…`); a major outside the pins keeps its floating tag. */
function getPostgresImage(major: string, variant: "debian" | "alpine"): string {
  const pins = variant === "alpine" ? IMAGE_PINS.postgresAlpine : IMAGE_PINS.postgres;
  return pins[major] ?? (variant === "alpine" ? `postgres:${major}-alpine` : `postgres:${major}`);
}

/**
 * The role `deploy.sh`'s report reads as: the `reportRole` answer, else `softure_report`. Never the app's own role,
 * which may write (issue #1876); deploy.sh grants the role SELECT only and refuses one that can change data.
 */
function getReportRole(answers: InitAnswers): string {
  return answers.reportRole ?? DEFAULT_REPORT_ROLE;
}

/** The compose lines of the worker's limits (`--worker-cpus`, `--worker-memory`, `--worker-tmpfs`), in that order. */
function buildWorkerLimitLines(answers: InitAnswers): string[] {
  return [
    answers.workerCpus === undefined ? null : `    cpus: ${answers.workerCpus}`,
    answers.workerMemory === undefined ? null : `    mem_limit: ${answers.workerMemory}`,
    answers.workerTmpfs === undefined ? null : `    tmpfs:\n      - /tmp:size=${answers.workerTmpfs}`,
  ].filter((line) => line !== null);
}

function buildValues(options: PlanInitFilesOptions): Record<string, string | boolean> {
  const { answers, facts, cliVersion } = options;
  const isEveryPath = answers.paths.includes("/");
  const workerLimitLines = hasWorker(facts) ? buildWorkerLimitLines(answers) : [];
  const workerImage = hasWorkerImage(facts, answers);
  const image = answers.image ?? "";
  return {
    name: answers.name,
    domain: answers.domain,
    domainPattern: answers.domain.replaceAll(".", "\\\\."),
    image,
    cliVersion,
    database: facts.hasDatabase,
    worker: hasWorker(facts),
    workerHeartbeat: hasWorkerHeartbeat(facts),
    workerHealthFile: WORKER_HEALTH_FILE,
    workerImage,
    workerImageName: getWorkerImage(image),
    workerDockerfile: answers.workerDockerfile ?? "",
    workerServiceImage: workerImage ? getWorkerImage(image) : image,
    hasWorkerLimits: workerLimitLines.length > 0,
    workerLimitLines: workerLimitLines.join("\n"),
    dataVolume: answers.dataVolume !== undefined,
    dataPath: answers.dataVolume ?? "",
    namedVolumes: hasOwnTraefik(answers) || facts.hasDatabase || answers.dataVolume !== undefined,
    databaseName: answers.name.replaceAll("-", "_"),
    publicDir: facts.hasPublicDir,
    healthPath: getHealthPath(facts),
    healthRoute: facts.hasHealthRoute,
    publicPathsJson: listPublicPaths(answers, facts).map((path) => JSON.stringify(path)).join(", "),
    verifyRouteLines: formatVerifyRouteLines(listVerifyRoutes(answers, facts)),
    www: answers.www,
    hasAcmeEmail: answers.acmeEmail !== undefined,
    acmeEmail: answers.acmeEmail ?? "",
    hasAppEnv: answers.env.length > 0,
    appEnvLines: answers.env.map((name) => `      ${name}: \${${name}:?}`).join("\n"),
    appRule: buildAppRule(answers, facts),
    pathsNote: isEveryPath ? " on every path" : ` on ${answers.paths.join(", ")}`,
    hasRowCountTables: facts.hasDatabase && answers.tables.length > 0,
    rowCountTablesJson: answers.tables.map((table) => JSON.stringify(table)).join(", "),
    schemaUrl: DEPLOY_SCHEMA_URL,
    traefikImage: IMAGE_PINS.traefik,
    postgresVersion: getPostgresVersion(facts),
    postgresImage: getPostgresImage(getPostgresVersion(facts), "debian"),
    postgresToolsImage: getPostgresImage(getPostgresVersion(facts), "alpine"),
    nodeImage: IMAGE_PINS.node,
    nodeWorkerImage: IMAGE_PINS.nodeDebian,
    reportRole: getReportRole(answers),
    workflowsRef: answers.workflowsRef ?? MASTER_WORKFLOWS_REF,
    workflowsPinned: (answers.workflowsRef ?? MASTER_WORKFLOWS_REF) !== MASTER_WORKFLOWS_REF,
    esbuildVersion: TEMPLATE_VERSIONS.esbuild,
    cloudflare: answers.cdn === "cloudflare",
    edge: answers.edge !== undefined,
    tunnel: answers.tunnel === true,
    ownTraefik: hasOwnTraefik(answers),
    appDependsOn: facts.hasDatabase || answers.tunnel === true,
    cloudflaredImage: IMAGE_PINS.cloudflared,
    backupCliVersion: TEMPLATE_VERSIONS.backup,
    offsiteEnvLines: OFFSITE_BACKUP_ENV_NAMES.map((name) => `  ${name}: \${${name}:-}`).join("\n"),
    offsiteEnvNames: OFFSITE_BACKUP_ENV_NAMES.join(" "),
    edgeNetwork: answers.edge ?? "",
    switchServices: getSwitchServices(answers, facts),
    cloudflareRanges: CLOUDFLARE_RANGES.join(","),
  };
}

/** Renders every file init writes for this app; pure apart from reading the templates. */
export function planInitFiles(options: PlanInitFilesOptions): PlannedFile[] {
  const readTemplate = options.readTemplate ?? readPackagedTemplate;
  if (getHost(options.answers) === "cloudflare") return planCloudflareFiles(options, readTemplate);
  const base = buildValues(options);
  const included = TEMPLATE_FILES.filter((file) => file.isIncluded(options.facts, options.answers));
  const compose = included.find((file) => file.target === COMPOSE_FILE);
  // The caller workflow passes the secrets the compose file requires by name, so both come from the same text.
  const composeText = compose ? renderTemplate(readTemplate(compose.template), base) : "";
  const required = findRequiredNames(composeText).map((variable) => variable.name);
  const values: TemplateValues = {
    ...base,
    secretNames: required.length > 0 ? required.join(", ") : "none",
    hasSecretNames: required.length > 0,
    secretNameList: required.join(" "),
    secretEnvLines: required.map((name) => `          ${name}: \${{ secrets.${name} }}`).join("\n"),
  };
  const planned = included.map((file) => ({
    path: file.target,
    text: file === compose ? composeText : renderTemplate(readTemplate(file.template), values),
    mode: file.mode,
  }));
  if (!hasWorkerImage(options.facts, options.answers) || options.answers.workerDockerfile === undefined) return planned;
  // Right after the app's Dockerfile, at the path the caller workflow builds it from.
  const workerDockerfile = {
    path: options.answers.workerDockerfile,
    text: renderTemplate(readTemplate(WORKER_DOCKERFILE_TEMPLATE), values),
    mode: FILE_MODE,
  };
  return [...planned.slice(0, 1), workerDockerfile, ...planned.slice(1)];
}

/** The `compatibility_date` written into a new `wrangler.jsonc`; the app moves it forward when it tests a newer one. */
const CLOUDFLARE_COMPATIBILITY_DATE = "2026-11-01";

/** The Hyperdrive ID written until `--hyperdrive-id` names the real one; `wrangler deploy` refuses it. */
const HYPERDRIVE_ID_PLACEHOLDER = "<hyperdrive-id: wrangler hyperdrive create>";

/** The Worker's own entry, OpenNext's handler wrapped with the request database (and the jobs tick). */
const WORKER_ENTRY = "worker.ts";

/** Every file `init --host=cloudflare` can write, in the order it reports them. */
const CLOUDFLARE_TEMPLATE_FILES: readonly TemplateFile[] = [
  { template: "cloudflare/wrangler.jsonc.tmpl", target: "wrangler.jsonc", mode: FILE_MODE, isIncluded: always },
  { template: "cloudflare/open-next.config.ts.tmpl", target: "open-next.config.ts", mode: FILE_MODE, isIncluded: always },
  { template: "cloudflare/worker.ts.tmpl", target: WORKER_ENTRY, mode: FILE_MODE, isIncluded: withDatabase },
  {
    template: "cloudflare/cloudflare-sockets.d.ts.tmpl",
    target: "cloudflare-sockets.d.ts",
    mode: FILE_MODE,
    isIncluded: withDatabase,
  },
  { template: "scripts/migrate.ts.tmpl", target: "scripts/migrate.ts", mode: FILE_MODE, isIncluded: withDatabase },
  { template: "cloudflare/.github/workflows/deploy.yml.tmpl", target: ".github/workflows/deploy.yml", mode: FILE_MODE, isIncluded: always },
  { template: "cloudflare/.github/workflows/backup.yml.tmpl", target: ".github/workflows/backup.yml", mode: FILE_MODE, isIncluded: withDatabase },
  {
    template: "cloudflare/.github/workflows/backup-verify.yml.tmpl",
    target: ".github/workflows/backup-verify.yml",
    mode: FILE_MODE,
    isIncluded: withDatabase,
  },
  { template: "deploy.json.tmpl", target: "deploy.json", mode: FILE_MODE, isIncluded: always },
];

/** The Worker's `main`: the generated entry with a database, else OpenNext's own worker. */
function getWorkerMain(facts: AppFacts): string {
  return facts.hasDatabase ? WORKER_ENTRY : ".open-next/worker.js";
}

function planCloudflareFiles(options: PlanInitFilesOptions, readTemplate: (path: string) => string): PlannedFile[] {
  const { answers, facts } = options;
  const secrets = answers.env;
  const values: TemplateValues = {
    ...buildValues(options),
    // deploy.json's VPS-only parts: the hooks of --cdn and the row counts of deploy.sh.
    cloudflare: false,
    hasRowCountTables: false,
    main: getWorkerMain(facts),
    observability: facts.hasObservability === true,
    cloudflarePostgresMajor: CLOUDFLARE_POSTGRES_MAJOR,
    backupCliVersion: CLOUDFLARE_BACKUP_CLI_VERSION,
    compatibilityDate: CLOUDFLARE_COMPATIBILITY_DATE,
    hyperdriveId: answers.hyperdriveId ?? HYPERDRIVE_ID_PLACEHOLDER,
    hasPlacementRegion: answers.placementRegion !== undefined,
    placementRegion: answers.placementRegion ?? "",
    hasSecretNames: secrets.length > 0,
    secretNames: secrets.length > 0 ? secrets.join(", ") : "none",
    secretNameList: secrets.join(" "),
    secretsRequiredJson: secrets.map((name) => JSON.stringify(name)).join(", "),
    secretEnvLines: secrets.map((name) => `          ${name}: \${{ secrets.${name} }}`).join("\n"),
  };
  return CLOUDFLARE_TEMPLATE_FILES.filter((file) => file.isIncluded(facts, answers)).map((file) => ({
    path: file.target,
    text: renderTemplate(readTemplate(file.template), values),
    mode: file.mode,
  }));
}

function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

export interface WriteInitFilesResult {
  written: string[];
  skipped: string[];
}

/**
 * Writes the planned files under `dir`. An existing file (or link) is skipped unless `force`; a forced one is
 * removed first, so the write never follows a link out of the app.
 */
export function writeInitFiles(options: { dir: string; files: PlannedFile[]; force: boolean }): WriteInitFilesResult {
  const result: WriteInitFilesResult = { written: [], skipped: [] };
  for (const file of options.files) {
    const target = join(options.dir, file.path);
    if (exists(target)) {
      if (!options.force) {
        result.skipped.push(file.path);
        continue;
      }
      rmSync(target, { force: true });
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.text, { mode: file.mode, flag: "wx" });
    // `mode` above is masked by the umask; the script must be executable whatever the shell's umask is.
    chmodSync(target, file.mode);
    result.written.push(file.path);
  }
  return result;
}
