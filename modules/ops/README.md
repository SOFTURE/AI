# @softure-ai/ops

**Depends on:** core, db.

## 1. What it provides

The operational basics of a SOFTURE app: `GET /api/health` that checks the database and every
enabled module, a container recipe that runs `softure migrate` once before the app starts under
least-privilege database roles, a helper for safe ops scripts (dry run by default, `--commit`
writes, one transaction, a guard test), and a build info route that tells which release, commit and process answer
(section "Build info" below).

## 2. Installation

```bash
npm install @softure-ai/ops
```

Peer dependencies: `drizzle-orm`, and `next` (optional) for `@softure-ai/ops/next`. It ships no
copy of Next or React, so the app's are the only ones in play.

## 3. Configuration

```ts
// softure.config.ts
import { ops } from "@softure-ai/ops";

modules: [
  // ...the app's other modules,
  ops(),
  // or with the app's own checks and a longer limit:
  ops({ checks: { "app.queue": checkQueue }, timeoutMs: 5_000 }),
],
```

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `checks` | `Record<string, HealthCheck>` | `{}` | The app's own checks, run after the database and module checks. Names: lowercase letters, digits, `_ . -`; not `database` and not the id of a module with a check. |
| `timeoutMs` | integer 100…30000 | `3000` | How long one check may run before it counts as `timed_out`. |
| `detail` | `"status"` \| `"checks"` | `"status"` | `status`: the answer is `{ status }` only, so a stranger learns nothing. `checks`: it also lists every check by name and state. |
| `requireDatabase` | boolean | `true` | A config with `database: null` fails the `database` check (`ops.database_missing`), so an app started without `DATABASE_URL` answers 503 instead of 200. Set `false` only in an app that has no database. |
| `steady` | `string[]` | `[]` | Checks that cannot change while the process runs (a module proving its tables exist), by module id or `checks` name. They run until the first answer of the process in which every check passed, then are skipped; `database` and every check not listed run on every probe. A name that is no check fails the request; `database` cannot be listed. See "Steady checks" below. |
| `getDatabase` | `() => Promise<Queryable>` | none | A database for the check other than the config's. Rarely needed: with `database.handle` in the config, or a `pglite://` URL, the route already checks the process's one handle. |

**Module checks.** Any module contributes a check through the module contract, and it runs whenever
the module is listed in the config:

```ts
export const notes = defineModule({
  manifest: { /* ... */ },
  // ...
  health: async ({ db }) => {
    await (db as Queryable).execute(sql`select 1 from notes.notes limit 1`);
    return ok();
  },
});
```

A `HealthCheck` is `(context: ModuleContext) => Promise<Result<undefined>>`. `ok()` is healthy; an
`Err`, a throw or running past `timeoutMs` is not. Keep it to one cheap query: it runs on every probe.

**Steady checks.** Most module checks only prove that the module's tables exist, which cannot change while a process
runs, yet a container health check and an uptime probe call the route for the life of the container (with eight
modules, 20 SQL statements per probe). List those checks in `steady`:

```ts
ops({ steady: ["auth", "connections", "feature-switches", "jobs", "mcp-access", "metering", "backup"] }),
```

Until the first `200` of the process every check runs, so a release with a missing table still fails its deploy;
after it each probe runs `select 1` and the checks not listed (here `files`, whose storage's free space and
writability can change at run time). The state is per process (per isolate on Cloudflare Workers), so a restart
checks everything again. With `detail: "checks"` the skipped checks are left out of the answer.

### Start gate (warm-up)

In a standalone Next.js server the first request of each page loads its modules (0.6 to 1.5 s, against about 0.1 s
afterwards). `docker compose up --wait` and the proxy send traffic as soon as `/api/health` answers 200, so after every
release the first visit of every screen is slow once. `runWarmUp` from `@softure-ai/ops/server` holds "healthy" until
the fresh server has served each page of the app's plan once: while it runs `isWarmingUp()` is true and the health
route answers `503 { "status": "starting" }` (no database query, `cache-control: no-store`).

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runWarmUp } = await import("@softure-ai/ops/server");
  // Not awaited: register() runs before the server listens.
  void runWarmUp({
    baseUrl: `http://127.0.0.1:${process.env.PORT ?? "3000"}`,
    openPlan: async () => ({
      requests: [{ path: "/" }, { path: "/login" }, { path: "/dashboard", headers: { cookie: await signInWarmUpUser() } }],
      close: () => signOutWarmUpUser(),
    }),
  });
}
```

- It polls `readyPath` (default `/api/health`) until the server answers anything, then calls `openPlan(baseUrl)` and
  requests each path once, one after another, with `redirect: "manual"` and the body read to the end (a streamed page
  renders while it is read). A request counts as warmed when its status is in `expect` (default 200 to 399).
- Never rejects. Every step is bounded: `requestTimeoutMs` (default 15 000) per request, `totalTimeoutMs` (default
  60 000) for the whole warm-up, waiting included; requests left when the total runs out are skipped, and `close` still
  runs. The health route then answers as usual, warm or not.
- One log line at the end through `logger` (an `{ info, warn }` subset of `@softure-ai/observability`'s `Logger`;
  default the console): `server.warmed_up durationMs=2300 warmed=12 failed=0 skipped=0`, as a warning with `problem`
  (`server_not_answering`, `plan_not_opened`, `plan_not_closed`) and the error kind when something went wrong.
- The image's `HEALTHCHECK --start-period` must be longer than `totalTimeoutMs`: Docker counts a failed probe inside
  the start period as nothing, after it as a failure.
- Which pages to warm, and how a session for them is opened and ended, stays in the app.

## 4. Mounting

```ts
// app/api/health/route.ts
export { GET } from "@softure-ai/ops/next";
```

| Situation | Code | Body (`detail: "status"`) | Body (`detail: "checks"`) |
| --- | --- | --- | --- |
| every check passes | 200 | `{ "status": "ok" }` | `{ "status": "ok", "checks": { "database": "ok", "notes": "ok" } }` |
| a warm-up runs (`runWarmUp`) | 503 | `{ "status": "starting" }` | `{ "status": "starting" }` |
| any check fails or times out | 503 | `{ "status": "unavailable" }` | `{ "status": "unavailable", "checks": { "database": "failed", "notes": "timed_out" } }` |
| the config has no database (`DATABASE_URL` unset), `requireDatabase` on | 503 | `{ "status": "unavailable" }` | `{ "status": "unavailable", "checks": { "database": "failed", "notes": "ok" } }` |
| `ops()` not in the config | 500 | (Next's error page; the log names the fix) | |

- Checks run in this order and all at once: `database` (`select 1`; when the config has no database it
  fails with `ops.database_missing`, or is left out with `requireDatabase: false`), each enabled
  module's check under the module id, then the app's `checks`. A config built as
  `database: process.env.DATABASE_URL ? { url } : null` (so that `next build` runs without one) therefore
  reports the missing secret: the log says `health check "database" failed: ops.database_missing`.
- The answer carries `cache-control: no-store`, and `next build` lists the route as dynamic (ƒ):
  a cached "ok" is exactly the false green this endpoint exists to prevent. The handler calls
  `connection()` from `next/server` itself, so it stays dynamic whatever Next's default for `GET`
  handlers is and with Cache Components on. The one-line mount is all it takes: a route segment config
  cannot ride along (`export { GET, dynamic } from "@softure-ai/ops/next"` fails `next build` with
  "It mustn't be reexported", measured on Next 16).
- Causes go to the server log only: `health check "notes" failed: core.database_failed`, or the
  error class and SQLSTATE (`errorLogLabel`), never an error message, a query or a URL.
- The route is public and has no input. Concurrent requests share one run of the checks (single
  flight), so a flood of probes costs one query per check at a time. It is not rate-limited through
  `@softure-ai/security` on purpose: that would make health depend on the database it reports on.
- Which database the route checks: `getDatabase` when set; else the config's `database.handle`
  (the app's own); else, for `pglite://`, the shared handle the modules use (a second PGlite
  instance on one directory would corrupt it); else its own pool of two connections per Postgres
  URL, so a busy app pool cannot starve the probe. `closeHealthDatabases()` from
  `@softure-ai/ops/next` closes that pool on shutdown. Ops scripts open the configured handle too.
- Programmatic use (no Next): `createHealthResponse(config)` returns the route's `Response`;
  `collectHealthChecks(config, db)` and `runHealthChecks(context, { checks, timeoutMs })` run the checks
  alone. All three come from `@softure-ai/ops/server`, together with `closeHealthDatabases()`, `runWarmUp`,
  `isWarmingUp()` and `resetHealthState()` (forgets the first pass and any warm-up, for tests).

### Testing the route

`GET` is `connection()` plus `createHealthResponse(getSoftureConfig())`. Test the answer through
`createHealthResponse`: it takes the config as an argument and its entry does not import Next, so the
test needs no mock, no registry and no Vitest setting.

```ts
// app/api/health/route.test.ts
import { createHealthResponse } from "@softure-ai/ops/server";
import { config } from "../../../softure.config";

it("answers 503 and only the status when the database fails", async () => {
  // A config whose ops() has getDatabase: () => Promise.reject(new Error("down")).
  const response = await createHealthResponse(config);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
});
```

Calling the mounted `GET` itself in Vitest takes two more steps, both because it runs outside Next:

1. `@softure-ai/ops/next` imports `next/server` without a file extension (Next's bundler resolves only the
   bare specifier; the `.js` form bypasses its per-runtime alias and breaks `next build`). Next has no
   `exports` map, so plain Node ESM fails with `Cannot find module '…/node_modules/next/server'`. Let
   Vitest process the package: `test: { server: { deps: { inline: [/@softure-ai\//] } } }`.
2. `connection()` throws `` `connection` was called outside a request scope `` in a test. Stub it:

```ts
const { connection } = vi.hoisted(() => ({ connection: vi.fn(() => Promise.resolve()) }));
vi.mock("next/server", () => ({ connection }));
// …then `await GET()`, and `expect(connection).toHaveBeenCalledTimes(1)` keeps the route dynamic.
```

## 5. Migrations and tables

None. The module has no schema. Its container recipe runs the migrations of every other module
(section "Container recipe" below).

## 6. Environment variables

The module reads none. The container recipe uses these on the containers:

| Variable | Where | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | app, migrate | the app connects as the app role; the migrate step as the migrator role |
| `SOFTURE_MIGRATOR_PASSWORD`, `SOFTURE_APP_PASSWORD` | postgres (first start) | required by `recipes/initdb/01-roles.sql` for a role it creates; an existing role keeps its password |
| `SOFTURE_MIGRATOR_ROLE`, `SOFTURE_APP_ROLE` | postgres (first start) | role names; default `softure_migrator`, `softure_app`; may name existing roles |
| `SOFTURE_LEDGER_SCHEMAS` | postgres (first start) | schemas whose tables the app role reads but never writes; default `softure,drizzle` |
| `SOFTURE_APP_SCHEMAS` | `existing-database.sql` | schemas left to the app's own migration role; default `public,drizzle` |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | build | same value for every build when instances come from different builds (docs/02 §8) |
| `SOFTURE_RELEASE` | app | the release tag the build info route answers, read on every request; `softure-deploy init`'s compose file sets it to `${TAG}` |
| `SOFTURE_BUILD_COMMIT` | build | the commit `withBuildInfo` inlines; else `GITHUB_SHA`, else `git rev-parse HEAD`. The deploy workflow passes the tag's commit as a build argument |

## 7. Switches

None.

## 8. Appearance

No components. The dictionaries name the check states for an admin view.

## 9. Copy

`health.ok`, `health.failed`, `health.timed_out`, `health.unavailable` in `src/messages/en.ts`. The endpoint itself answers codes, not copy.

## 10. Hooks

- `health` on any module's `defineModule` (section 3).
- `checks` in `ops({ checks })` for the app's own.

To tell the operator when a check fails, a scheduled job runs the same checks and passes the report to
`alertFromHealthReport` of `@softure-ai/alerts` ([alerts README](../alerts/README.md), "Health checks").

## 11. GDPR

Stores and exports nothing. The health answer carries no personal data; ops scripts print what
their `before` and `after` return, so a script that touches personal data returns ids, not emails.

## 12. Limitations

- A check past `timeoutMs` is reported as `timed_out`, but its query keeps running until the
  database answers; the pool of two connections and single flight keep that from piling up.
- One endpoint for liveness and readiness. Orchestrators that restart on a failed liveness probe
  restart the app while the database is down; point liveness at a page instead if that matters.
- `.env.prod` rendering and release notes are not part of this module: `@softure-ai/deploy` covers
  them for a one-VPS app.
- `recipes/existing-database.sql` takes over every non-system schema except the app's own
  (`SOFTURE_APP_SCHEMAS`); a database shared with something other than the SOFTURE app lists the
  other tenant's schemas there too.
- The read-only ledgers rest on an event trigger, which needs a superuser to install (the postgres
  image's `POSTGRES_USER` is one). A managed Postgres without event triggers keeps the app role's
  write privileges on ledgers created later; revoke them by hand after each new ledger table.

## Build info

A deploy that only waits for `GET /api/health` cannot tell a fresh container from a stale one: a failed pull or a
rolled-back stack answers 200 too. The build info route answers which build runs, so the deploy's smoke check
(`softure-deploy smoke`, `build-info-path` of `@softure-ai/deploy`'s workflow) can compare it with the tag it just
deployed, and an assistant can check a "done" against production in one request.

```ts
// next.config.ts: the commit and the build time, inlined at build (the image has no git)
import { withBuildInfo } from "@softure-ai/ops/next-config";
export default withBuildInfo(nextConfig);

// app/api/health/build/route.ts
import { createBuildInfoRoute } from "@softure-ai/ops/next";
export const GET = createBuildInfoRoute();
```

```json
{
  "release": "v1.4.0",
  "commit": "0123456789abcdef0123456789abcdef01234567",
  "builtAt": "2026-10-29T14:30:00.000Z",
  "startedAt": "2026-10-29T15:01:12.345Z"
}
```

- `release`: `SOFTURE_RELEASE` of the container's environment, read on every request (init's compose file sets it to
  the deployed tag). `commit` and `builtAt`: `SOFTURE_BUILD_COMMIT` and `SOFTURE_BUILD_TIME`, which `withBuildInfo` puts
  into the config's `env` at build and Next inlines wherever code reads them as `process.env.<NAME>`. `startedAt`: the
  process start; a deploy starts a fresh container, so it is the deploy's time. An unset value is `null`.
- `withBuildInfo(config, { commit?, builtAt?, cwd?, env? })` keeps the app's own `env` entries. The commit is the
  option, else `SOFTURE_BUILD_COMMIT` of the build's environment (the deploy workflow's build argument; declare
  `ARG SOFTURE_BUILD_COMMIT` before `npm run build`, as init's Dockerfile does), else `GITHUB_SHA`, else
  `git rev-parse HEAD`; a value that is not 7 to 64 hex digits is skipped with a warning, and none leaves it empty.
- The route is public and carries only the build, never user data, with `cache-control: no-store`; it calls
  `connection()`, so it is never prerendered. Mount it under a prefix the app's access proxy lets through (the health
  prefix, as above), or give the smoke check the proxy's headers (`build-info-headers`).
- `createBuildInfoRoute({ release, commit, builtAt, changelog })` takes explicit values over the environment (an app
  that lists `@softure-ai/ops` in `serverExternalPackages`, where Next does not inline, passes
  `commit: process.env.SOFTURE_BUILD_COMMIT` and `builtAt: process.env.SOFTURE_BUILD_TIME` from its route file).
  `changelog` is a function whose result the route answers as `changelog`, e.g. the JSON
  `softure-deploy changelog --out=lib/changelog.json` writes before the build (the newest roadmaps' finished items):
  `createBuildInfoRoute({ changelog: () => changelog })` with `import changelog from "@/lib/changelog.json"`. A
  provider that throws answers `changelog: null` and logs the error class; the build info still answers.
- `fields` is a function whose result, a plain object, the route answers at the top level next to the build facts:
  the app's own facts a deploy should check, e.g. `createBuildInfoRoute({ fields: () => ({ toolListVersion,
  toolCount }) })` for an MCP server's tool list. The deploy's smoke check compares them with expected values
  (`softure-deploy smoke --expect-file`, `build-info-expect`), so a stale container that answers the right release but
  an old tool list fails. `release`, `commit`, `builtAt`, `startedAt` and `changelog` win over a field of the same
  name. A provider that throws or returns something other than an object adds no field and logs it; the build info
  still answers, and a smoke check that expects a field names it as missing. Answer only public values.
- Without Next: `readBuildInfo(options)` and `createBuildInfoResponse(options)` from `@softure-ai/ops/server`; the type
  is `BuildInfo` from `@softure-ai/ops`.

## Container recipe

One image, two roles: `node server.js` serves the app; `node migrate.mjs` applies the migrations of
every enabled module once, before the app starts, so the schema cannot drift from the code on it.
The verified instance is the example app: [`Dockerfile`](../../examples/next-app/Dockerfile),
[`compose.container.yaml`](../../examples/next-app/compose.container.yaml) and
[`scripts/container.mjs`](../../examples/next-app/scripts/container.mjs) (`npm run e2e:container`,
CI job `container` in `.github/workflows/e2e.yml`).

**1. The migrate script** the app owns ([db README §4](../../foundation/db/README.md)):

```ts
// scripts/migrate.ts
import { runMigrateCli } from "@softure-ai/db/cli";
import config from "../softure.config";

process.exitCode = await runMigrateCli({ config, argv: process.argv.slice(2) });
```

**2. The image** (`next.config.ts` has `output: "standalone"` and `serverExternalPackages: ["@softure-ai/db", "pg"]`):
In production, name the base image by version and digest (`node:22.x.y-alpine@sha256:…`) instead of the floating tag
below: `softure-deploy init` writes the pins of `@softure-ai/deploy` and refreshes them with each release
([Pinned base images](../../tools/deploy/README.md#pinned-base-images)).

```dockerfile
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN CI=true npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
# A bundle cannot find package folders: copy each module's SQL out first, then bundle the runner.
RUN npx tsx scripts/migrate.ts --export-migrations ./softure-migrations \
 && npx esbuild scripts/migrate.ts --bundle --platform=node --format=esm --target=node22 \
      --external:pg --external:@electric-sql/pglite \
      --external:drizzle-orm/pglite --external:drizzle-orm/node-postgres --outfile=migrate.mjs

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 --ingroup nodejs nextjs
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/migrate.mjs ./migrate.mjs
COPY --from=builder /app/softure-migrations ./softure-migrations
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s --retries=3 \
  CMD node -e "require('node:http').get('http://127.0.0.1:3000/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server.js"]
```

The export runs the app's own script, so it loads the same config the bundle does. A config that
imports `server-only` needs `npx tsx --conditions=react-server scripts/migrate.ts …` and esbuild
`--alias:server-only=./scripts/empty.mjs` (an empty file); path aliases (`@/…`) need nothing extra,
tsx and esbuild both read `paths` from `tsconfig.json`. The [db README](../../foundation/db/README.md)
has the same commands.

`pg` reaches the runner through the standalone output (the app lists `@softure-ai/db` and `pg` in
`serverExternalPackages`, db README §2), which is why the bundle keeps it external. `HEALTHCHECK` lives in the image, not only in compose, so
it travels to every place the image runs; `node -e` because alpine has no curl. It probes every 2 s while the app
starts and every 30 s once healthy, since each check starts a Node process (`--start-interval` needs Docker Engine 25).

**3. The roles.** Mount [`recipes/initdb/`](recipes/initdb/01-roles.sql) into the postgres container's
`/docker-entrypoint-initdb.d`. On the first start it creates:

| Role | Privileges | Used by |
| --- | --- | --- |
| `softure_migrator` | `CONNECT, CREATE` on the database, `USAGE, CREATE` on `public`; owns every schema it migrates | the migrate step |
| `softure_app` | `CONNECT`; `USAGE` on the migrator's schemas; `SELECT, INSERT, UPDATE, DELETE` on their tables; `USAGE, SELECT` on their sequences (default privileges); `SELECT` only on ledger tables (`softure.migrations`, `drizzle.__drizzle_migrations`) | the app |

The image's `POSTGRES_USER` is a superuser, so an app connecting as it turns a leaked URL into
control of the server. With these roles, a leaked app URL can read and change rows, but cannot
create, alter, drop or truncate anything, nor write a migration ledger: an event trigger the file
installs takes `INSERT, UPDATE, DELETE, TRUNCATE` back from every table created in a ledger schema
(both checked by the container run). Postgres lets every role
connect to a new database by default; revoke `CONNECT` from `PUBLIC` on other databases of the
cluster when it hosts more than this app.

An **existing database** runs both files by hand, as the superuser (with the same environment
variables), then switches the URLs. Both files can run again; the second run changes nothing:

```bash
psql -v ON_ERROR_STOP=1 -U postgres -d app -f recipes/initdb/01-roles.sql
psql -v ON_ERROR_STOP=1 -U postgres -d app -f recipes/existing-database.sql
```

`existing-database.sql` hands every schema to the migrator except the app's own
(`SOFTURE_APP_SCHEMAS`, default `public,drizzle`), which keep their owner; the app role gets row
privileges everywhere and read-only access to ledgers. Event trigger functions (the ledger guard of
`01-roles.sql` among them) always stay with the superuser. An app that already migrates its own tables
(`public` and a `drizzle` ledger owned by an app role) picks one of three ways:

| Way | Set | Result |
| --- | --- | --- |
| Two migrators (default) | nothing, or `SOFTURE_APP_SCHEMAS` with every schema of the app | the app's role keeps migrating its schemas; `softure_migrator` migrates the modules |
| Reuse the app's role | `SOFTURE_MIGRATOR_ROLE=<that role>` (no `SOFTURE_MIGRATOR_PASSWORD` needed: an existing role is kept as it is) | one role migrates both; the module schemas move to it |
| One new migrator for everything | after both files: `REASSIGN OWNED BY <app role> TO softure_migrator;` (as the superuser, in this database; never `BY postgres`) | `softure_migrator` owns `public`'s tables and the app's ledger too; the app's migrate step connects as it |

**4. Compose.** The migrate step is a one-off service from the same image; the app waits for it:

```yaml
services:
  migrate:
    image: ghcr.io/acme/app:${TAG}
    command: ["node", "migrate.mjs", "--migrations-dir", "./softure-migrations"]
    environment:
      DATABASE_URL: postgresql://softure_migrator:${SOFTURE_MIGRATOR_PASSWORD}@postgres:5432/app
    depends_on:
      postgres: { condition: service_healthy }
    restart: "no"
  app:
    image: ghcr.io/acme/app:${TAG}
    environment:
      DATABASE_URL: postgresql://softure_app:${SOFTURE_APP_PASSWORD}@postgres:5432/app
    depends_on:
      migrate: { condition: service_completed_successfully }
```

A failed migration stops the deploy before the new code serves a request; the old container keeps
running. `node migrate.mjs --plan` shows what a deploy would apply.

## Safe ops scripts

One-off changes to a live database (grant access, fix a record) follow one pattern:

- **dry run by default**: the script runs in a transaction that is rolled back and prints what it
  would change; only `--commit` writes;
- **one transaction**: everything commits or nothing does, also when the script throws;
- **measured**: the script returns the state `before` and `after` its change, read inside the open
  transaction; a report without both is refused;
- **strict input**: `--key=value` arguments through a zod schema; unknown or repeated arguments are
  usage errors (exit 2), never ignored;
- **secrets off argv**: keys the script lists in `secrets` also come as `--<key>-file=<path>`, or
  `--<key>-file=-` from stdin, so a password never lands in shell history or `docker exec`'s argv;
- **a guard test** runs the real script on a test database, with and without commit.

```ts
// scripts/rename-note-script.ts
import { ok } from "@softure-ai/core";
import { defineOpsScript, refuseOpsScript } from "@softure-ai/ops/scripts";
import { sql } from "drizzle-orm";
import { z } from "zod";

export const renameNote = defineOpsScript({
  name: "rename-note",
  description: "Renames one note.",
  usage: ["--id=<number>   the note", "--title=<text>  its new title"],
  args: z.strictObject({ id: z.coerce.number().int().positive(), title: z.string().min(1).max(100) }),
  run: async (tx, args) => {
    const before = (await tx.execute(sql`select id, title from notes.notes where id = ${args.id}`)).rows;
    if (before.length !== 1) return refuseOpsScript(`expected 1 note, found ${String(before.length)}`);
    await tx.execute(sql`update notes.notes set title = ${args.title} where id = ${args.id}`);
    const after = (await tx.execute(sql`select id, title from notes.notes where id = ${args.id}`)).rows;
    return ok({ before: before[0], after: after[0] });
  },
});

// scripts/rename-note.ts (bundled with esbuild like migrate.ts, run in the app container)
import { runOpsMain } from "@softure-ai/ops/scripts";
import * as configModule from "../softure.config";
import { renameNote } from "./rename-note-script";

void runOpsMain(renameNote, configModule);
```

A script that also writes to a database it opens itself (an account copied into another
instance) gets `run(tx, args, { commit })`: `commit` is false on a dry run, so the script rolls its
own transaction back too. Everything written through `tx` needs no such care.

`runOpsMain(script, configModule)` is the whole entry: it reads `process.argv.slice(2)`, runs the
script and sets `process.exitCode` (0 done, 1 refused or failed, 2 usage error). It needs no
top-level `await` and takes the config module in any shape it arrives in: an app without
`"type": "module"` whose scripts run under `tsx` gets `softure.config.ts` as CommonJS, wrapped in
`{ default }` (sometimes twice); the config itself, `{ default }` and `{ config }` work too. A module
with no config in it is one error line and exit code 1. `runOpsScript({ script, argv, config })` is
the same run with an explicit config and argv that returns the exit code.

```bash
docker compose exec app node rename-note.mjs --id=7 --title=Fixed            # dry run
docker compose exec app node rename-note.mjs --id=7 --title=Fixed --commit   # writes
```

A script that takes a secret names it, and the operator pipes it in:

```ts
export const setPassword = defineOpsScript({
  name: "set-password",
  description: "Sets the password of one account.",
  usage: ["--email=<address>", "--password=<text>  better: --password-file=- (stdin)"],
  secrets: ["password"],
  args: z.strictObject({ email: z.string().min(1), password: z.string().min(12) }),
  run: async (tx, args) => { /* ... */ },
});
```

```bash
printf '%s' "$NEW_PASSWORD" | docker compose exec -T app node set-password.mjs --email=a@example.com --password-file=- --commit
```

`--<key>-file` reads the file (or stdin) and drops one trailing newline; giving `--password` and
`--password-file` together, or stdin twice, is a usage error that names the arguments, never the value.

Output: the mode, `before: {...}`, `after: {...}`, then `COMMITTED` or
`DRY RUN: rolled back, nothing was written. Add --commit to write.` Exit codes: 0 done, 1 refused or
failed (nothing written; a database error is printed as its class and SQLSTATE, never its query),
2 usage error. The script connects with the config's `DATABASE_URL`, so inside the app container it
has the app role's privileges: rows, not schema.

On a VPS deployed with `@softure-ai/deploy`, the operator runs a script from their own machine:
`softure-deploy run --host=<ssh host> <script> [args]` reaches the server's forced command and runs the
script of the live image (every `scripts/ops/<name>.ts` is bundled into `ops/<name>.mjs`); see the deploy README,
["Ops scripts and reports on the server"](../../tools/deploy/README.md#ops-scripts-and-reports-on-the-server).
`softure-deploy run --local <script> [args]` runs the same `scripts/ops/<name>.ts` on this machine against
`DATABASE_URL`, so a local or staging run needs no wrapper of its own.

**The guard test** (vitest, PGlite with the module's migrations):

```ts
const db = await createTestDatabase([notes()]);
// ...insert the rows the case needs
const dry = await executeOpsScript(db.db, renameNote, { id: 7, title: "Fixed" }, { commit: false });
expect(dry).toMatchObject({ ok: true, value: { committed: false } }); // and the row is unchanged
const refused = await executeOpsScript(db.db, renameNote, { id: 99, title: "x" }, { commit: true });
expect(refused).toMatchObject({ ok: false, error: "ops.script_refused" }); // and nothing changed
```

`executeOpsScript(db, script, args, { commit })` returns `{ ok: true, value: { committed, report } }`
or the script's refusal, and lets thrown errors through after the rollback.
