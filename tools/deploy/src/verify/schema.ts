import { z } from "zod";
import { TABLE_NAME_PATTERN } from "../db/row-counts.js";
import { DEFAULT_WEB_BOT_AUTH_KEY_ENV } from "./web-bot-auth.js";

export const DEPLOY_SCHEMA_URL = "https://unpkg.com/@softure-ai/deploy/schema/deploy.schema.json";

/** Default time one request may take, in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 10_000;

const HEADER_NAME = /^[a-z0-9!#$%&'*+.^_`|~-]+$/;

/** Request methods a route may use; `GET` and `HEAD` carry no body. */
const ROUTE_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

/** Request headers `fetch` sets itself or that would point the request elsewhere; a route cannot set them. */
const RESERVED_REQUEST_HEADERS = new Set(["host", "content-length", "connection", "transfer-encoding"]);

/** A path on the app's host: `//` would make the URL protocol-relative and point at another host. */
const ROUTE_PATH = /^\/(?!\/)\S*$/;

/** One header check: text the value must contain, or `{ startsWith }` for text it must begin with (both case-insensitive). */
const headerMatchSchema = z.union([
  z.string().min(1),
  z
    .strictObject({ startsWith: z.string().min(1).describe("Text the header value must begin with (case-insensitive).") })
    .describe("A check anchored at the start of the header value."),
]);

const headerChecksSchema = z
  .record(
    z.string().regex(HEADER_NAME, "a header name in lower case"),
    z
      .union([headerMatchSchema, z.array(headerMatchSchema).min(1), z.null()])
      .describe(
        "Text the header value must contain (case-insensitive), { startsWith } for text it must begin with, a list of such checks it must all pass, or null when the header must be absent.",
      ),
  )
  .describe(
    "Headers by lower-case name: text the value must contain, { startsWith } for text it must begin with, a list of such checks, or null when the header must be absent.",
  );

const requestHeadersSchema = z
  .record(
    z
      .string()
      .regex(HEADER_NAME, "a header name in lower case")
      .refine((name) => !RESERVED_REQUEST_HEADERS.has(name), "a header the request sets itself (host, content-length, connection, transfer-encoding)"),
    z.string().describe("The header value sent."),
  )
  .default({})
  .describe("Headers sent with the request, by lower-case name, on top of verify's own (user-agent, accept, cache-control).");

/** `sha256:<hex>` (the Agent Skills Discovery format) or the bare hex. */
export const SHA256_PATTERN = /^(sha256:)?[0-9a-f]{64}$/;

const SEVERITIES = ["fail", "warn"] as const;

const severitySchema = z.enum(SEVERITIES);

const routePathSchema = z.string().regex(ROUTE_PATH, "a path that starts with a single /");

const sitemapLoopSchema = z
  .strictObject({
    sitemap: routePathSchema.describe("Path of the sitemap on the verified URL's host, e.g. /sitemap.xml (a urlset, not a sitemap index)."),
    match: z.string().min(1).optional().describe("Text an entry's path must contain, e.g. /blog/; without it, every entry."),
  })
  .describe("One row per <loc> of the sitemap whose path contains match.");

const indexLoopSchema = z
  .strictObject({
    index: routePathSchema.describe("Path of a JSON index on the verified URL's host, e.g. /.well-known/agent-skills/index.json."),
    items: z.string().min(1).default("skills").describe("Key of the index's list of entries."),
    url: z.string().min(1).default("url").describe("Key of an entry's URL (a path or an absolute URL)."),
    digest: z
      .string()
      .min(1)
      .nullable()
      .default("digest")
      .describe("Key of an entry's SHA-256 (sha256:<hex>), checked against the served bytes; null checks no digest."),
  })
  .describe("One row per entry of a JSON index (Agent Skills Discovery by default), with the entry's digest as sha256.");

/** An environment variable's name: the key itself must never be in deploy.json. */
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SIGNATURE_HEADERS = ["signature", "signature-input", "signature-agent"];

function isHttpOrigin(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const url = new URL(text);
  return (url.protocol === "https:" || url.protocol === "http:") && text.replace(/\/$/, "") === url.origin;
}

const webBotAuthSchema = z
  .strictObject({
    keyEnv: z
      .string()
      .regex(ENV_NAME, "an environment variable name (letters, digits and _), never the key itself")
      .default(DEFAULT_WEB_BOT_AUTH_KEY_ENV)
      .describe("The variable holding the Ed25519 seed (base64url JWK d, what agent-ready web-bot-auth key prints)."),
    agent: z
      .string()
      .refine(isHttpOrigin, "an http or https origin, e.g. https://example.com")
      .optional()
      .describe("Signature-Agent: the origin whose key directory lists the key; default the verified URL's origin."),
  })
  .describe(
    "Signs every request of the route with Web Bot Auth (RFC 9421, Ed25519, tag web-bot-auth); an unset or malformed variable fails the route by name.",
  );

const httpStatusSchema = z.int().min(100).max(599);

const warnOnSchema = z
  .strictObject({
    status: z
      .array(httpStatusSchema)
      .min(1)
      .superRefine((statuses, context) => {
        const duplicates = new Set(statuses.filter((status, index) => statuses.indexOf(status) !== index));
        for (const status of duplicates) context.addIssue({ code: "custom", message: `${status} is listed twice` });
      })
      .meta({ uniqueItems: true })
      .describe("Statuses that only warn, e.g. [404] for a resource that exists once a secret is configured."),
  })
  .describe(
    "A response with a listed status is a WARN row and the route's other checks are skipped; any other mismatch keeps the route's severity.",
  );

const routeSchema = z
  .strictObject({
    path: routePathSchema
      .optional()
      .describe("Path on the verified URL, starting with /; a query string is allowed. Not with forEach."),
    forEach: z
      .union([sitemapLoopSchema, indexLoopSchema])
      .optional()
      .describe(
        "Instead of path: the route is checked for every entry of a sitemap or a JSON index, each entry's path requested on the verified URL's origin.",
      ),
    status: httpStatusSchema.default(200).describe("Expected HTTP status (redirects are not followed)."),
    contains: z
      .array(z.string().min(1))
      .default([])
      .describe("Markers the response body must contain, for example a heading only the real page has."),
    excludes: z
      .array(z.string().min(1))
      .default([])
      .describe("Markers the response body must not contain, for example the text of an error page."),
    count: z
      .record(z.string().min(1), z.int().min(0).describe("How many times the marker occurs (non-overlapping)."))
      .optional()
      .describe("Markers by exact number of occurrences, e.g. { \"Content-Signal:\": 1 }."),
    within: z
      .enum(["head"])
      .optional()
      .describe("Checks contains, excludes and count only between <head> and </head>."),
    sha256: z
      .string()
      .regex(SHA256_PATTERN, "sha256:<64 hex> or 64 lower-case hex characters")
      .optional()
      .describe("SHA-256 the response's exact bytes must have."),
    redirect: z
      .string()
      .min(1)
      .optional()
      .describe("Expected Location of a redirect: a path on the verified URL or an absolute URL. Needs a 3xx status."),
    headers: headerChecksSchema.default({}),
    method: z
      .enum(ROUTE_METHODS)
      .default("GET")
      .describe("Request method. A POST route runs on every verify: make it one the app treats as a no-op or a check."),
    body: z.string().optional().describe("Request body, sent as is; set its content-type in requestHeaders. Not with GET or HEAD."),
    requestHeaders: requestHeadersSchema,
    webBotAuth: webBotAuthSchema.optional(),
    severity: severitySchema
      .default("fail")
      .describe("fail: a failed check fails verify; warn: the row reads WARN and verify still passes."),
    warnOn: warnOnSchema.optional(),
  })
  .refine((route) => (route.path === undefined) !== (route.forEach === undefined), {
    message: "a route needs a path or a forEach, not both",
    path: ["path"],
  })
  .refine((route) => route.webBotAuth === undefined || !SIGNATURE_HEADERS.some((name) => name in route.requestHeaders), {
    message: "webBotAuth computes signature, signature-input and signature-agent itself",
    path: ["requestHeaders"],
  })
  .refine((route) => route.redirect === undefined || (route.status >= 300 && route.status < 400), {
    message: "a redirect needs a 3xx status",
    path: ["status"],
  })
  .refine((route) => route.warnOn === undefined || !route.warnOn.status.includes(route.status), {
    message: "a warnOn status cannot be the route's expected status",
    path: ["warnOn"],
  })
  .refine((route) => route.body === undefined || (route.method !== "GET" && route.method !== "HEAD"), {
    message: "a body needs a method other than GET or HEAD",
    path: ["body"],
  })
  .refine(
    (route) =>
      route.method !== "HEAD" ||
      (route.contains.length === 0 && route.excludes.length === 0 && route.count === undefined && route.sha256 === undefined),
    { message: "a HEAD response has no body to hold markers", path: ["method"] },
  )
  .refine(
    (route) => route.within === undefined || route.contains.length > 0 || route.excludes.length > 0 || route.count !== undefined,
    { message: "within needs contains, excludes or count", path: ["within"] },
  )
  .describe("One route to request and what its response must look like.");

const verifySchema = z
  .strictObject({
    timeoutMs: z
      .int()
      .min(100)
      .max(120_000)
      .default(DEFAULT_TIMEOUT_MS)
      .describe("Time one request may take, in milliseconds; --timeout overrides it."),
    headers: headerChecksSchema
      .default({})
      .describe("Header checks for every route (security headers); a route's own entry for the same name wins."),
    routes: z.array(routeSchema).min(1).describe("Routes checked by softure-deploy verify, in report order."),
    tlsMinDays: z
      .int()
      .min(1)
      .max(365)
      .optional()
      .describe(
        "Fewest days the TLS certificate of the verified https URL may have left; fewer, or an untrusted certificate, fails verify.",
      ),
    originSeverity: severitySchema
      .default("fail")
      .describe("fail: an origin that accepts a direct connection (--origin) fails verify; warn: the row reads WARN."),
  })
  .describe("What softure-deploy verify checks after a deploy.");

/** An absolute path inside the image, segments of plain characters (`..` is refused separately). */
const IMAGE_PATH = /^(\/[A-Za-z0-9_.@+-]+)+$/;

const tableNameSchema = z.string().regex(TABLE_NAME_PATTERN, "a table or schema.table in lower snake case");

const databaseSchema = z
  .strictObject({
    rowCountTables: z
      .array(tableNameSchema)
      .min(1)
      .superRefine((tables, context) => {
        const duplicates = new Set(tables.filter((table, index) => tables.indexOf(table) !== index));
        for (const table of duplicates) context.addIssue({ code: "custom", message: `${table} is listed twice` });
      })
      .meta({ uniqueItems: true })
      .optional()
      .describe("Tables softure-deploy row-counts compares when --tables is not given: table or schema.table."),
    access: z
      .enum(["host", "compose-exec"])
      .optional()
      .describe(
        "How deploy.sh reaches the database: host (default) connects to 127.0.0.1:5432 as postgres with POSTGRES_PASSWORD; compose-exec runs pg_dump and psql in the postgres service as POSTGRES_USER on POSTGRES_DB of .env.prod, for a Postgres that publishes no port.",
      ),
    appMigrations: z
      .strictObject({
        journal: z
          .string()
          .regex(IMAGE_PATH, "an absolute path in the image")
          .refine((path) => !path.split("/").includes(".."), "a path without .. segments")
          .describe("The app migrator's journal in the image, e.g. /app/drizzle/meta/_journal.json ({ \"entries\": [...] })."),
        ledger: tableNameSchema.optional().describe("The ledger table the app migrator fills; default drizzle.__drizzle_migrations."),
      })
      .optional()
      .describe("An app's own migrations: the schema step refuses an image whose journal lists fewer entries than the ledger has rows."),
    excludeTableData: z
      .array(tableNameSchema)
      .min(1)
      .optional()
      .describe("Tables whose rows stay out of deploy.sh's backups (their definition stays), e.g. a table of IP addresses."),
    verifyBackup: z
      .enum(["weekly", "daily", "never"])
      .optional()
      .describe(
        "How often deploy.sh's maintain run test-restores its new backup into a throwaway database and compares the rowCountTables (less excludeTableData) with the live counts: weekly (default, the Sunday run), daily or never.",
      ),
  })
  .describe("Settings of the database steps of softure-deploy.");

/** Hook names are step names in deploy.sh's output, so these are taken. */
export const BUILT_IN_STEP_NAMES = [
  "command",
  "lock",
  "archive",
  "files",
  "settings",
  "pull",
  "postgres",
  "backup",
  "schema",
  "row-counts-before",
  "switch",
  "traefik",
  "row-counts-after",
  "tag",
  "cron",
  "env",
  "images",
  "restore",
  "verify-backup",
  "offsite-backup",
  "plan",
  "disk-before",
  "releases",
  "tools-images",
  "dangling",
  "build-cache",
  "images-prune",
  "disk-after",
] as const;

const HOOK_NAME = /^[a-z][a-z0-9-]{0,39}$/;
/** Five cron fields of digits and `* / , -`: nothing a crontab line could read as more than a schedule. */
export const CRON_SCHEDULE_PATTERN = /^[0-9*/,-]+( [0-9*/,-]+){4}$/;

const hookNameSchema = z
  .string()
  .regex(HOOK_NAME, "a lower-case word of letters, digits and -, at most 40")
  .refine((name) => !(BUILT_IN_STEP_NAMES as readonly string[]).includes(name), "a name deploy.sh uses for its own step")
  .describe("The hook's name: its step line in deploy.sh's output (step|<name>|ok).");

const argumentsSchema = z
  .array(z.string().min(1).regex(/^[^\n\r\0]*$/, "one line without NUL"))
  .min(1);

const composeHookFields = {
  name: hookNameSchema,
  compose: argumentsSchema.describe(
    "Arguments of docker compose --env-file .env.prod --file docker-compose.yml, e.g. [\"run\", \"--rm\", \"migrate\", \"node\", \"import.mjs\"].",
  ),
};
const runHookFields = {
  name: hookNameSchema,
  run: argumentsSchema.describe(
    "A command run on the host in the app folder, e.g. [\"bash\", \"hooks/check-env.sh\"] for a script the release ships in the compose file's folder (installed 0644, so call it through bash).",
  ),
};

const hookSchema = z
  .union([z.strictObject(composeHookFields), z.strictObject(runHookFields)])
  .describe("One app step: compose arguments or a host command; it gets TAG, IMAGE and PREVIOUS_TAG, its output goes to stderr.");

const scheduleSchema = z
  .string()
  .regex(CRON_SCHEDULE_PATTERN, "five cron fields of digits and * / , -")
  .optional()
  .describe("Its own crontab line with this schedule (deploy.sh maintain <name>) instead of the daily maintain run.");

const maintainHookSchema = z
  .union([z.strictObject({ ...composeHookFields, schedule: scheduleSchema }), z.strictObject({ ...runHookFields, schedule: scheduleSchema })])
  .describe("One app step of maintenance: in the daily maintain run, or on its own schedule.");

const hooksSchema = z
  .strictObject({
    "pre-migrate": z
      .array(hookSchema)
      .optional()
      .describe("After the backup, the schema guard and the row counts, before the switch (whose migrate service runs first); a failure puts the previous files back."),
    "post-up": z
      .array(hookSchema)
      .optional()
      .describe("After the release is live (tag recorded, cron installed); a failure fails the release and rolls nothing back."),
    maintain: z.array(maintainHookSchema).optional().describe("After the daily backup and image cleanup, or on their own schedule."),
  })
  .superRefine((hooks, context) => {
    const names = [...(hooks["pre-migrate"] ?? []), ...(hooks["post-up"] ?? []), ...(hooks.maintain ?? [])].map((hook) => hook.name);
    const duplicates = new Set(names.filter((name, index) => names.indexOf(name) !== index));
    for (const name of duplicates) context.addIssue({ code: "custom", message: `the hook name ${name} is used twice` });
  })
  .describe("App steps deploy.sh runs at named points of a deploy and of maintenance, in the listed order.");

/** A folder of the data volume, relative to its mount path: plain segments, never `..` or `.`. */
const DATA_FOLDER = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/;

const dataSchema = z
  .strictObject({
    backupPaths: z
      .array(z.string().regex(DATA_FOLDER, "a folder of the data volume relative to its mount path, e.g. cache/paid (no .., no leading /)"))
      .min(1)
      .superRefine((paths, context) => {
        const duplicates = new Set(paths.filter((path, index) => paths.indexOf(path) !== index));
        for (const path of duplicates) context.addIssue({ code: "custom", message: `${path} is listed twice` });
      })
      .meta({ uniqueItems: true })
      .optional()
      .describe(
        "Folders of the data volume (init --data-volume) archived next to every database backup, with the same retention, e.g. a cache of paid results; rebuildable files stay out. Needs the database part.",
      ),
  })
  .describe("The data volume shared by the app and the worker (init --data-volume).");

/** How many release folders, and with them image versions, deploy.sh keeps on the host by default. */
export const DEFAULT_RELEASE_KEEP = 5;
/** The fewest: the live release and the rollback target. */
export const MIN_RELEASE_KEEP = 2;
export const MAX_RELEASE_KEEP = 50;

const releasesSchema = z
  .strictObject({
    keep: z
      .int()
      .min(MIN_RELEASE_KEEP)
      .max(MAX_RELEASE_KEEP)
      .default(DEFAULT_RELEASE_KEEP)
      .describe(
        `How many of the newest release folders deploy.sh keeps (default ${String(DEFAULT_RELEASE_KEEP)}, at least ${String(MIN_RELEASE_KEEP)}: the live release and one rollback). A deploy, the daily maintain run and cleanup remove the rest. Image tags do not follow it: only the live and the previous tag stay.`,
      ),
  })
  .describe("Retention of the releases on the server.");

/** A path Cloudflare Access can match as a prefix: the same characters the host inventory's bypassPaths take. */
const PUBLIC_PATH = /^\/[A-Za-z0-9._~/-]*$/;

const publicPathsSchema = z
  .array(z.string().regex(PUBLIC_PATH, "a path starting with / of letters, digits and . _ ~ / -, e.g. /api/health"))
  .superRefine((paths, context) => {
    const duplicates = new Set(paths.filter((path, index) => paths.indexOf(path) !== index));
    for (const path of duplicates) context.addIssue({ code: "custom", message: `${path} is listed twice` });
    if (paths.includes("/") && paths.length > 1) context.addIssue({ code: "custom", message: "/ already makes every path public; list it alone" });
  })
  .meta({ uniqueItems: true })
  .describe(
    "Paths (prefixes) that must answer without a login: health, OAuth and MCP endpoints, unsubscribe links, webhooks; [\"/\"] for a public app. verify should check only these, and softure-host app add makes each one a Cloudflare Access bypass.",
  );

export const deploySchema = z
  .strictObject({
    $schema: z.string().optional().describe("JSON Schema of this file, for editor completion."),
    publicPaths: publicPathsSchema.optional(),
    releases: releasesSchema.optional(),
    database: databaseSchema.optional(),
    data: dataSchema.optional(),
    hooks: hooksSchema.optional(),
    verify: verifySchema.optional(),
  })
  .describe("deploy.json: the app's deploy settings read by softure-deploy.");

export type DeployConfig = z.output<typeof deploySchema>;
export type VerifyConfig = NonNullable<DeployConfig["verify"]>;
export type VerifyRoute = VerifyConfig["routes"][number];
export type HeaderChecks = VerifyRoute["headers"];
export type RouteLoop = NonNullable<VerifyRoute["forEach"]>;
export type Severity = (typeof SEVERITIES)[number];
export type DeployConfigInput = z.input<typeof deploySchema>;
export type DeployHooks = NonNullable<DeployConfig["hooks"]>;
export type DeployHook = NonNullable<DeployHooks["pre-migrate"]>[number];
export type MaintainHook = NonNullable<DeployHooks["maintain"]>[number];

export type ParsedDeployConfig = { ok: true; config: DeployConfig } | { ok: false; issues: string[] };

/** `deploy.json` from untrusted JSON: the config, or one `path: message` line per problem. */
export function parseDeployConfig(value: unknown): ParsedDeployConfig {
  const result = deploySchema.safeParse(value);
  if (result.success) return { ok: true, config: result.data };
  const issues = result.error.issues.map((issue) => {
    const path = issue.path.map(String).join(".");
    // A bad record key reports "Invalid key in record"; the key's own issue says what is wrong with it.
    const message = issue.code === "invalid_key" ? (issue.issues[0]?.message ?? issue.message) : issue.message;
    return `${path === "" ? "(root)" : path}: ${message}`;
  });
  return { ok: false, issues };
}

export function getDeployJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(deploySchema, { io: "input" }),
    $id: DEPLOY_SCHEMA_URL,
    title: "deploy.json for @softure-ai/deploy",
  };
}
