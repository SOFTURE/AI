# @softure-ai/db

The database layer every SOFTURE module stands on. Standard:
[docs/02-module-standard.md](../../docs/02-module-standard.md) §4.

## 1. What it provides

A pg/PGlite client chosen by URL, a migrator that runs each module's SQL in the module's own
Postgres schema (with a ledger, checksums, a lock, a dry run and adoption of existing tables),
`createTestDatabase` for unit tests, the `softure migrate` command, a module-level process database
(`createProcessDatabase`) with an entry-point guard for tests, `drizzleAppMigrations` for the app's own
drizzle folder, raw parameterized queries for scripts (`queryDatabase`, `openRawDatabase`) and helpers that
read the Postgres error behind a failed query (`findDriverError`, `isConstraintViolation`).

## 2. Installation

```bash
npm install @softure-ai/db drizzle-orm
```

Node ≥ 22, **ESM only**: module packages locate their migrations through `import.meta.url`, which a
CJS bundle (esbuild `--format=cjs`) leaves empty, so `resolveMigrationsDir` throws naming the bundle
format; the app script below also uses top-level await. Bundle migrate scripts with `--format=esm`.
`drizzle-orm` (`^0.45.2`) is a peer dependency, so the app, the modules and
this package share one drizzle.

The drivers are optional peers: install the one the app's URL uses, and only that one goes into the
app image. Each loads only when a URL needs it.

```bash
npm install pg                                   # postgres:// and postgresql://
npm install @electric-sql/pglite                 # pglite:// (dev without a server)
npm install -D @electric-sql/pglite              # a Postgres app's createTestDatabase, --adopt and baseline
npm install -D @types/pg                         # only with skipLibCheck: false
```

| Needs | `pg` (`^8.11.0`) | `@electric-sql/pglite` (`^0.5.0 \|\| ^0.6.0`) |
| --- | --- | --- |
| `postgres://`, `postgresql://` | yes | no |
| `pglite://` | no | yes |
| `createTestDatabase` (`@softure-ai/db/testing`) | no | yes (dev) |
| `softure migrate --adopt`, an app `baseline` (compare against a scratch PGlite) | URL's driver | yes |

A URL whose driver is missing fails at the first connection: `createDatabase: postgres:// URLs need
the "pg" package, which is not installed; …`, with Node's error as `cause`.

**Next.js.** List this package and the driver in `serverExternalPackages`:

```ts
// next.config.ts
const nextConfig: NextConfig = {
  serverExternalPackages: ["@softure-ai/db", "pg"], // or "@electric-sql/pglite" for pglite://
};
```

Bundled, the package's `import()` of each driver and drizzle adapter is resolved at build time, so
`next build` fails with `Can't resolve '@electric-sql/pglite'` in an app without PGlite (drizzle's
adapter imports it statically). External, it loads from `node_modules` at run time, and standalone
output tracing follows the same imports, so `.next/standalone` carries the installed driver and
drizzle and nothing else (the example app installs `pg` only:
[`next.config.ts`](../../examples/next-app/next.config.ts)). The config and the shared handles live on `globalThis`, so this copy and the modules bundled next
to it share them. Hiding the imports from the bundler instead (`turbopackIgnore`) builds, but
tracing skips the driver and the image fails at the first query.

## 3. Configuration

The database URL comes from the app config (`database.url` in `defineSoftureConfig`), usually
`process.env.DATABASE_URL`:

| URL | Driver |
| --- | --- |
| `postgres://…`, `postgresql://…` | node-postgres pool (production) |
| `pglite://<dir>` | PGlite, a real Postgres in-process, data in `<dir>` (dev without a server) |
| `pglite://` | PGlite in memory |

PGlite 0.6 runs PostgreSQL 19 and 0.5 runs PostgreSQL 18: a `pglite://<dir>` folder created under 0.5 does not open
under 0.6. After moving an app to PGlite 0.6, delete the dev folder and let `softure migrate` (and the app's seed)
recreate it; in-memory `pglite://` and `createTestDatabase` need nothing.

```ts
import { createDatabase, type Queryable } from "@softure-ai/db";

const handle = await createDatabase(config.database.url, { max: 10 }); // max: pg pool size
await handle.db.select().from(notes);   // drizzle
await handle.close();
```

- `createDatabase` options, all for the Postgres pool and ignored by PGlite: `max` (pool size, default 10),
  `idleTimeoutMillis` (how long a connection nobody uses stays open; node-postgres' default is 10 000, `0` never
  closes one) and `min` (connections that stay open however long they are idle, at most `max`; default 0; pg 8.16 or
  newer, an older pg ignores it). A wrong value throws and names the option. See "Keeping connections" below.
- `DatabaseHandle` is `{ kind: "postgres", db, pool, close } | { kind: "pglite", db, client, close }`.
- `Database<TSchema>` is the drizzle database of either driver; `Queryable<TSchema>` is a `Database`
  or an open transaction, so one helper serves both (`db.transaction(async (tx) => helper(tx))`).
  Without a type argument both accept any schema, so an app database made with
  `drizzle({ client, schema })`, and its transactions, pass to module functions as they are.
- `Queryable` is drizzle's driver-neutral `PgDatabase` base, so every builder overload works on it, for example
  `db.delete(t).where(...).returning({ id: t.id })` to get back only the key. Its `execute()` resolves to
  `QueryableResult`: `rows`, `rowCount`, `command` and `fields`, the fields both drivers report.
- An unsupported scheme throws, naming the scheme only; the URL (and its password) is never
  printed.

### Keeping connections

By default the pool closes a connection ten seconds after its last statement. A server whose requests come further
apart than that (an admin panel, an assistant's tool calls) opens its connections again for nearly every request: a
TCP connect, a new backend process and the password exchange for each, and a request that starts ten reads at once
opens ten. On a small shared host that is 100 ms or more per request, and a local benchmark never shows it, because
its requests follow each other at once. Tell the pool to keep them, and give that pool to every module through
`database.handle` (`getSharedDatabase` keeps one handle per URL for the whole process, which is what `handle` asks
for, and takes a `pglite://` URL too):

```ts
// softure.config.ts
import { getSharedDatabase } from "@softure-ai/db";

const url = process.env.DATABASE_URL ?? "";
defineSoftureConfig({
  // Two connections never close; the rest close after ten quiet minutes.
  database: { url, handle: () => getSharedDatabase(url, { max: 10, min: 2, idleTimeoutMillis: 600_000 }) },
  /* … */
});
```

Every kept connection is a backend process on the Postgres server (a few megabytes each) and counts against its
`max_connections` and against a pooler's or a managed plan's limit: keep what the app's quiet moments need, not
`max`. Not for `withRequestDatabase` (Workers), which opens and closes its own connection per request. To see what a
pool holds: `handle.pool.totalCount`, or `select count(*) from pg_stat_activity where datname = current_database()`.

### One handle per process

Modules open their database through the config, never on their own: the app's handle when
`database.handle` is set, otherwise one process-wide handle per URL (`getSharedDatabase(url)`). An
app that also has its own client must make sure both are the same handle. A second handle is a second
pool on Postgres; on `pglite://` it is a second PGlite instance on the same directory, which corrupts
it without an error (the next open fails with `could not locate a valid checkpoint record`).

**Either** hand the app's client to the config. The function is called on first use, never while the
config is defined (a build does not connect), and must return the app's one handle:

```ts
// db/client.ts: the app's own client, memoized: `next dev` re-evaluates modules on every change
import { PGlite } from "@electric-sql/pglite";
import { createPgliteHandle, createPostgresHandle, type DatabaseHandle } from "@softure-ai/db";
import pg from "pg";

const cache = globalThis as typeof globalThis & { appDatabase?: Promise<DatabaseHandle> };

export function getAppDatabase(url: string): Promise<DatabaseHandle> {
  cache.appDatabase ??= url.startsWith("pglite://")
    ? createPgliteHandle(new PGlite(url.slice("pglite://".length)))
    : createPostgresHandle(new pg.Pool({ connectionString: url }).on("error", () => undefined));
  return cache.appDatabase;
}

// softure.config.ts
const url = process.env.DATABASE_URL ?? "";
defineSoftureConfig({ database: { url, handle: () => getAppDatabase(url) }, /* … */ });
```

Every module adapter, the ops health route, `softure migrate` (and the app's migration hooks it
runs), `softure-blog`, `softure-mail` and ops scripts then use that handle; a command closes it
when it is done, which writes a `pglite://` directory back.

**Or** build the app's typed drizzle instance over the shared handle, so there is nothing to hand
over:

```ts
import { getSharedDatabase } from "@softure-ai/db";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";

export async function getDb() {
  const handle = await getSharedDatabase(config.database.url);
  return handle.kind === "postgres" ? drizzlePg({ client: handle.pool, schema }) : drizzlePglite({ client: handle.client, schema });
}
```

`getConfiguredDatabase(config.database)` is what modules call; app code that needs the database
the modules use can call it too. A migration run on a PGlite handle the app shares keeps the app's
session settings (`TimeZone`, `search_path`); only what the run changed is put back.

### One statement at a time per connection

Reads written for the pool may start several statements at once (`Promise.all`), which is right on a pool. The same
reads inside `db.transaction(...)`, or on a client taken with `pool.connect()`, send every statement to one
connection; pg 8 queues them and prints `Calling client.query() when the client is already executing a query is
deprecated` (once per process), and pg 9 refuses them. A pool built by `createDatabase` (and so `getSharedDatabase`,
`createProcessDatabase`) or wrapped by `createPostgresHandle` gives every client it hands out, `pool.connect()`
included, a `query` that starts a call only when the previous one on that client has settled, in the order asked:

- the statements, their number and their order on the wire stay the same; an idle client is called straight through;
- parallel reads on the pool itself still run on several connections;
- the callback form and submittables (`pg-cursor`, `pg-query-stream`) pass untouched.

A `pg.Client` the app builds itself, or a pool it never hands to `createPostgresHandle`, opts in with
`serializeClientQueries(client)` or `serializePoolQueries(pool)` from `@softure-ai/db` (each wraps once).

To keep a suite honest, `watchQueryOverlaps(pg.Client)` from `@softure-ai/db/testing` counts every call made while
the same client still has one in flight and collects the driver's warning (`QUERY_OVERLAP_WARNING`), which alone is
weak: Node prints it once per process.

```ts
import { watchQueryOverlaps } from "@softure-ai/db/testing";
import pg from "pg";

const overlaps = watchQueryOverlaps(pg.Client);
afterAll(() => {
  overlaps.stop();
  expect(overlaps.overlaps).toBe(0);
  expect(overlaps.warnings).toEqual([]);
});
```

### A module-level `db`

An app whose code imports one `db` everywhere, instead of awaiting a handle in each function,
creates it once with `createProcessDatabase`. `db` stands in for the shared handle's drizzle instance
(the one `getSharedDatabase(url)` gives the modules, so there is still one pool); every entry point
opens it first, and a query before that throws `Database is not open`:

```ts
// db/index.ts
import { createProcessDatabase } from "@softure-ai/db";
import * as schema from "./schema";

// A function: read on open(), so a script may load its environment after importing this file.
export const { db, open, close, withDatabase } = createProcessDatabase(() => process.env.DATABASE_URL ?? "", { schema });

// instrumentation.ts (the server): open once at startup
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await (await import("./db")).open();
}

// scripts/import.ts: opens, runs, closes (also when main throws)
await withDatabase(async (db) => { /* … */ });
```

`open()` is idempotent; `close()` closes the shared handle for that URL, which the modules use too,
so only a script's end calls it. With `schema`, `db.query.<table>` is typed and works.

`next dev` re-evaluates `db/index.ts` on a change, and a new evaluation would refuse queries until
something opens it again. `globalKey` keeps the open database on `globalThis`, so every evaluation
finds it (the open `db` keeps the schema it was opened with until a restart):

```ts
export const { db, open, close, withDatabase } = createProcessDatabase(() => process.env.DATABASE_URL ?? "", {
  schema,
  globalKey: "app",
});
```

In tests, `closeProcessDatabases()` in `afterEach` closes every process database the test opened.

**Entry-point guard.** An entry that forgets `open()` fails only at its first query. A test in the app
fails earlier: `expectEntriesOpenDatabase` (from `@softure-ai/db/testing`, needs `esbuild` as a dev
dependency) follows each entry's imports and throws, naming them, when an entry reaches the database
module without a call to `withDatabase(` or `open(` in its own source.
`findEntriesReachingDatabase` returns `{ entry, opens }[]` for the same check by hand:

```ts
// tests/entry-points.test.ts
import { expectEntriesOpenDatabase } from "@softure-ai/db/testing";

it("opens the database at every entry", async () => {
  await expectEntriesOpenDatabase({
    entries: ["src/instrumentation.ts", "src/mcp/stdio.ts", "scripts/import.ts"],
    clientModule: "src/db/index.ts",
    // an app helper that opens it counts too
    opens: [/\bwithDatabase\s*\(/, /\bopen\s*\(/, /\bopenConfiguredDatabase\s*\(/],
  });
});
```

### Raw queries for scripts

An operator or report script that reads with plain SQL opens its own handle on the URL, whichever
driver it names, and closes it at the end. Values bind to `$1`, `$2`, …; they never go into the text:

```ts
import { openRawDatabase } from "@softure-ai/db";

const database = await openRawDatabase(process.env.DATABASE_URL ?? "");
try {
  const rows = await database.query<{ email: string }>("select email from users where created_at > $1", [since]);
} finally {
  await database.close();
}
```

`queryDatabase(handle, text, values)` does the same over a handle the script already has.

### Several reads in one statement

A page that needs twenty small lists pays twenty round trips, each waiting for a pooled connection, and reads them
from twenty moments of the database. `readBatch` sends independent drizzle selects as one statement (each part a
`json_agg` subquery): one round trip, one snapshot, rows decoded with drizzle's own decoders and typed by each query.

```ts
import { batchPart, readBatch } from "@softure-ai/db";
import { asc, desc, getTableColumns } from "drizzle-orm";

const noteFields = getTableColumns(notes);
const tagFields = { id: tags.id, title: tags.title };
const { recent, allTags } = await readBatch(db, {
  recent: batchPart(noteFields, db.select(noteFields).from(notes).orderBy(desc(notes.createdAt)).limit(20)),
  allTags: batchPart(tagFields, db.select(tagFields).from(tags).orderBy(asc(tags.title))),
});
```

- Build each query from the **flat** field map it is paired with (`db.select(fields)`): columns are matched by
  position, so two tables with a same-named column can meet in one part.
- Each part keeps its own `order by`; an empty part is `[]`; `null` never reaches a decoder.
- Numeric, bigint and date/time columns travel as text, so their decoders see what a plain select gives them. An SQL
  expression travels as JSON and is decoded by its `mapWith`; cast it in SQL when its JSON form is not what you want.
- `database` is a `Queryable`, so a batch runs inside a transaction too; a part also runs alone (`await part.query`).
- Only for small reads that belong together: every part's rows come back in one value.

### Many rows written in one statement

A recomputation that changes many rows (relabel every row of an account, store a score per row) with one `update` per
row pays one round trip per row. drizzle's `update().set()` takes one value for every matched row; `writeBatch` writes
each row's own values in one `update ... from jsonb_to_recordset($1::jsonb)` statement per batch:

```ts
import { writeBatch } from "@softure-ai/db";
import { isNotNull } from "drizzle-orm";

const written = await writeBatch(db, things, {
  key: "id",                      // a property name, or several for a composite key
  set: ["payload", "score"],      // the property names each row writes
  rows: changed.map((thing) => ({ id: thing.id, payload: thing.payload, score: thing.score })),
  where: isNotNull(things.checkedAt), // optional: an extra condition on the target row
});
```

- One JSON parameter per statement, so the statement is the same on node-postgres and PGlite. Each value passes
  through its column's driver mapping and is cast to the column's SQL type (`jsonb`, arrays, timestamps, numerics,
  bigints), so it lands as a per-row `update().set()` would store it.
- `batchSize` (default 500) rows per statement: the count stays fixed up to a batch and grows by one per further
  batch, never per row. An empty `rows` sends nothing. Answers the number of rows written.
- `database` is a `Queryable`: pass a transaction when several batches must land together.
- Refused before any statement: a row without its key, the same key twice, a column both in `key` and `set`.
- `where` uses the table's own columns: the target is not aliased.
- Not for a single row (a plain `update` reads better) or a write that needs `returning` per row. Inserts and deletes
  already take lists in drizzle.

### Joining the reads of one turn

`readBatch` needs each reader rewritten as a part. A joined database needs no reader changed: the selects asked in the
same turn of the event loop (drizzle reads side by side, `Promise.all`) travel as one statement, one subquery per read,
and each caller still gets the rows, or the error, its own statement gives. Off by default.

```ts
// Workers or any handler wrapped in withRequestDatabase: the request's handle carries the joined database.
await withRequestDatabase({ url, waitUntil, joinReads: true }, handler);

// Node: one joined database per render, over the process's pool (lib/request-scope.ts as below).
import { createJoinedDatabase, getConfiguredDatabase, type Database } from "@softure-ai/db";

export async function getPageDatabase(): Promise<Database> {
  const handle = await getConfiguredDatabase(config.database);
  const scope = findRequestScope();
  if (scope === null) return handle.db;
  let joined = scope.get("joined-db") as Promise<Database> | undefined;
  if (joined === undefined) scope.set("joined-db", (joined = createJoinedDatabase(handle)));
  return joined;
}
```

- `createJoiningPool(pool)` is the node-postgres pool it runs on: only its promise-form `query` changes; `connect`,
  so transactions and dedicated clients, is the pool's own and never joined. A PGlite handle's database comes back
  unchanged (one in-process connection, no round trip to save).
- Each cell travels as `concat(column)`, the text the column's output function writes, which is what the wire carries,
  and is parsed by the caller's own type parsers (drizzle's included) in the caller's row mode.
- A statement text's first run in a process goes alone and teaches its columns (kept per pool, by text, for the last
  1,000 texts). A read also goes alone when it is the only one of its turn, when its last answer had more than 400
  rows, when its text is not a plain `select` (a `with`, a locking clause, `into`) or holds a comment, a `;`, a dollar
  quote or an `E'…'` string, when it is named, asks another row mode or passes a callback.
- At most 40 reads and 20,000 values per joined statement; rows wider than 100 columns nest.
- A joined statement that fails runs each read alone and is reported (`onJoinFailure`, by default one
  `console.warn` naming the error, never a value); a text that failed joined twice in a row while succeeding alone is
  no longer joined.
- The joined text holds no literal, so statement texts in traces stay free of values.
- What it saves is statements and connections (a page's round holds one pooled client instead of several); a page
  whose time is rendering will not get faster on a database one millisecond away.

### One store per server render

`findRequestScope()` from `@softure-ai/db/request-scope` (needs `react` 19, an optional peer) returns one `Map` per
React server render: a layout and its page share it, the next render gets a new one. Outside a render (a server
action, a route handler, a script, a test) it returns `null`, so nothing read before a write is served to the render
after it; a reader that shares work through the store does its own work there.

```ts
import { findRequestScope } from "@softure-ai/db/request-scope";

export async function findProjects(db: Queryable): Promise<Project[]> {
  const scope = findRequestScope();
  const cached = scope?.get("projects") as Promise<Project[]> | undefined;
  if (cached !== undefined) return cached;
  // Promise.resolve runs the query once; every later caller in the render awaits the same promise.
  const projects = Promise.resolve(db.select().from(projectsTable));
  scope?.set("projects", projects);
  return projects;
}
```

On a build that loads `@softure-ai/db` as a server external package, which is what `withDatabaseBuild` does for
`host: "vps"`, Node loads the package outside the React Server Components layer: its `react` is the client build, whose
`cache` keeps nothing, so `findRequestScope()` is always `null` there (and warns once in a Next.js server). Make the
finder in app code instead, which the app's build bundles in the server layer, and import it from there:

```ts
// lib/request-scope.ts
import { createRequestScope } from "@softure-ai/db/request-scope";
import { cache } from "react";

export const findRequestScope = createRequestScope(cache);
```

It behaves like the package's own finder on every host, so an app may use it everywhere. The same holds for any
package that keeps per-render state in React's `cache`, `@softure-ai/auth/next`'s `getCurrentUser` included: keep it
out of `serverExternalPackages`.

### Driver errors

`findDriverError(error)` returns `{ code, constraint, message }` of the Postgres error behind a failed
query (node-postgres and PGlite alike; drizzle wraps it as the `cause`), or `undefined`.
`isConstraintViolation(error, { code, constraint })` answers whether it is that SQLSTATE on that
constraint (any constraint when `constraint` is left out):

```ts
try {
  await db.insert(articles).values(article);
} catch (error) {
  if (!isConstraintViolation(error, { code: "23505", constraint: "articles_slug_key" })) throw error;
  return err("slug_taken");
}
```

### Running on Cloudflare Workers

On Workers a socket belongs to the request that opened it, so the process-wide pool cannot be shared
([docs/07](../../docs/07-runtime-providers.md)). Import from `@softure-ai/db/request`, the package's Workers-safe
entry (no filesystem), and wrap the Worker's fetch handler:

```ts
// worker.ts (around the OpenNext handler; `softure-deploy init --host=cloudflare` writes it)
import { registerCloudflareSockets, withRequestDatabase } from "@softure-ai/db/request";
import { connect } from "cloudflare:sockets";

registerCloudflareSockets(connect);

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) =>
    withRequestDatabase({ url: env.HYPERDRIVE.connectionString, waitUntil: (p) => ctx.waitUntil(p) }, (scope) =>
      handler.fetch(request, env, { waitUntil: scope.waitUntil, passThroughOnException: () => ctx.passThroughOnException() })),
};
```

Inside the scope `getConfiguredDatabase` answers the request's handle (a pool of one on the Hyperdrive URL, opened
on the first query), so every module works unchanged. The handle closes only when the response body has streamed to
the end (or the client cancelled it) and every promise passed to the scope's `waitUntil` (Next's `after()`) has
settled. Outside a scope on Workers `getConfiguredDatabase` and `getSharedDatabase` refuse with a message naming
`withRequestDatabase`; on Node nothing changes.

The build side is one call in `next.config.ts`, the same on both hosts:

```ts
import { withDatabaseBuild } from "@softure-ai/db/next-config";

export default withDatabaseBuild(nextConfig, { host: process.env.SOFTURE_HOST === "cloudflare" ? "cloudflare" : "vps", appDir: import.meta.dirname });
```

On `vps` it keeps `@softure-ai/db` and `pg` external; on `cloudflare` it bundles them, swaps PGlite for a stand-in
that refuses, and gives `pg` its Workers socket (through `registerCloudflareSockets`, since the proxy's bundle cannot
import `cloudflare:sockets` itself). PGlite is Node-only. Migrations never run in a Worker: `softure migrate` runs in CI with the
direct database URL. `createProcessDatabase` (a module-level `db`) is Node-only.

## 4. Mounting

Nothing to mount. Migrations run as a deploy step:

- **Dev:** `npx softure migrate` finds `softure.config.{ts,mts,js,mjs}` in the working directory
  (or `--config <file>`). The file must be one Node can import: `.js`/`.mjs`, or `.ts` where Node
  strips types (Node ≥ 22.18, relative imports written with `.ts`). Otherwise use the script below.
  The lookup is `@softure-ai/core/cli`'s, shared with `softure-mail` and `softure-blog`.
- **App script and container image:** the app owns a three-line script, which esbuild bundles:

```ts
// scripts/migrate.ts
import { runMigrateCli } from "@softure-ai/db/cli";
import config from "../softure.config";

process.exitCode = await runMigrateCli({ config, argv: process.argv.slice(2) });
```

```dockerfile
# build stage: copy each module's SQL next to the bundle, then bundle the runner
RUN npx tsx scripts/migrate.ts --export-migrations ./softure-migrations
RUN npx esbuild scripts/migrate.ts --bundle --platform=node --format=esm --target=node22 \
      --external:pg --external:@electric-sql/pglite \
      --external:drizzle-orm/pglite --external:drizzle-orm/node-postgres --outfile=migrate.mjs
# run stage (needs the URL's driver, and @electric-sql/pglite for --adopt or an app baseline)
COPY --from=builder /app/migrate.mjs ./migrate.mjs
COPY --from=builder /app/softure-migrations ./softure-migrations
CMD ["node", "migrate.mjs", "--migrations-dir", "./softure-migrations"]
```

A config that imports `server-only` throws under plain Node: run the export as
`npx tsx --conditions=react-server scripts/migrate.ts --export-migrations …` and bundle with
`--alias:server-only=./scripts/empty.mjs` (an empty file). Path aliases (`@/…`) need nothing extra: tsx and
esbuild both read `paths` from `tsconfig.json`. The [ops container recipe](../../modules/ops/README.md#container-recipe)
uses the same commands.

The drivers and drizzle's two driver adapters stay external: bundled, the adapter of a driver the app
does not install imports it at the top of `migrate.mjs`, which then fails at start. At run time they
come from the standalone output, which carries the installed driver and its adapter.

A bundle cannot find package folders (`import.meta.url` points at the bundle), hence
`--export-migrations` at build time and `--migrations-dir` at run time. The build stage needs no
`DATABASE_URL`: the config accepts an empty `database.url` (`DATABASE_URL ?? ""`) and only a command that
connects refuses it. The ledger's own migration
ships as code.

**Extensions.** PGlite makes an extension available only when it is loaded, so a migration with `CREATE EXTENSION`
(pgvector, trigrams) needs it in `createTestDatabase` too:

```ts
import { vector } from "@electric-sql/pglite-pgvector";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const database = await createTestDatabase(config.modules, { extensions: { vector, pg_trgm } });
```

The extensions are loaded into the template and every copy; the template is kept per set of extension names. On a
Postgres server the extension must be installed (e.g. the `pgvector/pgvector` image).

**The app's own migrations** run in the same step, through hooks. `before` runs ahead of the module
files (app tables a module references, normally the app's whole history), `after` behind them (app
migrations that reference a table a module creates). With drizzle, define them once and pass the same
object to the migrate script and to `createTestDatabase`:

```ts
// db/app-migrations.ts
import { drizzleAppMigrations, type AppMigrations } from "@softure-ai/db";

export const appMigrations: AppMigrations = {
  before: drizzleAppMigrations("./drizzle"),
  // only when an app migration needs a module table: a second drizzle folder, on its own ledger
  // after: drizzleAppMigrations("./drizzle-after", { migrationsTable: "__drizzle_migrations_after" }),
};

// scripts/migrate.ts
process.exitCode = await runMigrateCli({ config, argv: process.argv.slice(2), app: appMigrations });
```

- Order of a run: the ledger, `before`, the module files in dependency order, `after`. Everything
  runs under the migration lock, after every module file passed its checks; nothing runs when a check
  fails. The hooks run on every run, so they must skip what they already applied (drizzle does).
- A second drizzle folder needs a ledger of its own (`migrationsTable`, optionally `migrationsSchema`;
  the default is `drizzle.__drizzle_migrations`). Drizzle applies only files newer than the newest row of
  its ledger, so on a shared one every `after` file older than the newest `before` file would be skipped
  for good on a fresh database. `migrate` (and `--plan`, and `createTestDatabase`) refuses a `before` and
  an `after` `drizzleAppMigrations` on one ledger with `db.app_migrations_shared_ledger` before anything
  runs.
- A hook that throws is reported as `db.app_migration_failed` with the error and its causes (drizzle
  puts the Postgres message in `cause`). A failing `before` stops the run before any module file; a
  failing `after` leaves the module files applied.
- `--plan` runs no hook (it says so); `--adopt` without `--plan` runs `before` first, so the app
  migration that moves a table into the module's schema and the adoption are one command.

**A baseline: fresh databases after an adoption.** The app keeps its old migrations, so every fresh
database (the unit-test template, an integration stack, a reset dev database) recreates the tables it
moved into a module's schema before the module files run. `baseline` names, per module, the last module
file the app's own history creates; `migrate` then adopts or migrates by itself, on every database:

```ts
export const appMigrations: AppMigrations = {
  before: drizzleAppMigrations("./drizzle"),
  // the app's history creates auth's 0001 (users, sessions); 0002.. are new to it
  baseline: { auth: 1 },
};
```

- For a listed module the ledger has never seen, after `before` and after the modules it depends on:
  an empty schema is migrated normally; otherwise the schema is compared with what files 1..n create
  (as `--adopt` does), files 1..n are recorded as `adopted` and the later files are applied. A
  difference stops the run (`db.schema_mismatch`, every difference printed); nothing of that module is
  recorded and `after` does not run.
- Once the module is in the ledger the entry has no effect, so the same command serves every deploy.
  Keep the number when the module ships new files: it describes the app's history, which no longer
  changes.
- Only a prefix 1..n can be adopted (the ledger refuses a file numbered below an applied one): when the
  app's tables already carry a later file's change, align them in the app's own migration or raise n.
- A module that is not enabled, has no schema, or an n outside 1..files refuses the run before anything
  runs. `--plan` marks the files a baseline may adopt (`adopted if its schema already holds objects`).
- The comparison builds the reference on a scratch PGlite, only when a module is actually adopted,
  with stubs of the app tables `before` created (section 5, adoption).
- Under node-postgres a hook queries through the pool while the migrator holds one connection, so the
  pool needs at least two (`createDatabase`'s default is 10).
- The `softure` bin reads only the config; an app with its own migrations uses the script above.
- In a bundle, the drizzle folder must be copied next to the bundle, as the module files are.

**Options of `softure migrate`:**

| Option | Effect |
| --- | --- |
| (none) | apply every pending migration |
| `--plan` | print what would be applied (or adopted); change nothing |
| `--adopt <module>@<version>` | record an existing schema as migrated after comparing it, after applying the pending migrations of its dependencies (section 5) |
| `--through <n>` | with `--adopt`: adopt files 1..n only; the next migrate applies the rest |
| `--migrations-dir <dir>` | read module files from `<dir>/<module id>/` |
| `--export-migrations <dir>` | copy module files to `<dir>/<module id>/` and exit; needs no database; replaces older `.sql` copies and refuses a module folder holding anything else |

Exit codes: 0 done, 1 a problem or failure (each printed on stderr), 2 a usage error.

The same operations as functions: `migrate(handle, { modules, migrationsDir?, app?, onApplied?, onAdopted?, onAppMigrated? })`
(`runAppMigrations(handle, app, phase)` runs one hook alone under the lock),
`planMigrations(handle, { modules, app? })` (`pending`, and `baseline`: the pending files a baseline may adopt),
`adoptModule(handle, { modules, module, version, through?, dryRun? })`,
`exportMigrations(modules, dir)`. Each returns `{ ok: true, value } | { ok: false, error, problems }`;
`describeProblem(problem)` gives the English line.

For a deploy, `checkExportedMigrations(dir, journal)` runs the same comparison on an exported folder without the app
config: `journal` is `readJournal(session)` of the target database, and the result lists the pending files and the
ledger modules the folder does not hold, or every problem. `softure-deploy schema-guard` (`@softure-ai/deploy`) is
built on it.

## 5. Migrations and tables

**Owned:** schema `softure`, table `softure.migrations` (`id, module, version, name, checksum,
module_version, method ('applied' | 'adopted'), applied_at`, primary key `(module, version)`).

**Module files** (`migrations/NNNN_<lower_snake>.sql`, numbered 1..n without gaps):
- the file opens with a comment block that contains `Rollback:` and says how to undo it;
- no top-level statement may begin, end or abort a transaction (`BEGIN`, `COMMIT`, `ROLLBACK`,
  `END`, `ABORT`, `START TRANSACTION`, `PREPARE TRANSACTION`); bodies in quotes or dollar quotes
  (PL/pgSQL `BEGIN … END;`) are fine, SQL-standard `BEGIN ATOMIC` bodies are not. Each file runs in
  its own transaction with its ledger row, and a file that still ended it is reported as such,
  not as rolled back;
- unqualified names land in the module's schema: the runner runs `CREATE SCHEMA IF NOT EXISTS` and
  `SET LOCAL search_path TO <schema>, public` first. Name other modules' tables with their schema
  (`REFERENCES notes.notes (id)`), and create extensions `WITH SCHEMA public`.

**Each run:** the ledger, the app's `before` hook, modules in dependency order (`sortModulesByDependencies`), files in number order.
Before anything runs, every file of every module is checked: an applied file that was edited or
renamed (`db.migration_changed`), deleted (`db.migration_missing`), or a new file numbered below an
applied one (`db.migration_out_of_order`) refuses the whole run. The run holds a session-level
`pg_advisory_lock`, so a second runner waits, then finds nothing to do. A failing file is rolled
back completely and stops the run; the files before it stay applied. The migration connection is
closed after the run, never returned to the pool. The app's `after` hook runs last (section 4).

**Derived tables** (issue #2053): after `after`, every run (also one with nothing pending) gives each existing table a
module lists in its manifest's `derivedTables` the comment `softure:derived` (`DERIVED_TABLE_COMMENT`) and clears it
from a module table no longer listed; a listed table the schema lacks is skipped. Backups read the mark
(`@softure-ai/deploy`, `@softure-ai/backup`) and leave those rows out; `pg_dump` keeps the comment, so a restored copy
is marked too. A failed `COMMENT` (the runner does not own the table) is `db.derived_mark_failed`, with the migrations
applied.

**Refused modules:** the id `softure`; the schemas `softure`, `public`, `information_schema`,
`drizzle` (drizzle's ledger in every app), `pg_*` and names over 63 bytes; migrations without a `dbSchema`.

**Adoption** ([docs/05](../../docs/05-adoption-playbook.md) step 3): after the app's own migration
moved its tables into the module's schema, `--adopt <module>@<version>` (with `--plan` first)
builds the schema the module's migrations create on a scratch PGlite and compares it with the live
one through `pg_catalog`: relations (and whether they are unlogged), columns (type, collation,
not null, default, identity, generated), sequences with their parameters, constraints and indexes
(names and definitions), triggers, functions, and enum, domain, range and composite types. Only an
exact match records the files as `adopted`; every difference is printed (`missing in database: …`,
`unexpected in database: …`). `--through <n>` compares with and adopts files 1..n only; the next
migrate applies the rest. The version must equal the enabled module's and the module must be new to
the ledger. The pending migrations of the modules it depends on are applied first (listed as
`apply` lines; a dry run applies nothing); when one fails because its tables exist too, adopt that
module first. Module SQL may reference the app's own tables (`REFERENCES public.app_users (id)`):
the scratch database first gets stubs of every table outside the ledger, the enabled modules'
schemas and `drizzle`, copied from the live database (columns with their types, primary keys,
unique constraints, plain unique indexes and the enum types they use; no defaults, NOT NULL, checks
or foreign keys). The tables must therefore exist when the comparison runs: `--adopt` and a baseline
run `before` first, a `--plan` dry run reads only what is already there. A stub that cannot be
created (a domain or extension type) is skipped, and named in the failure when the module needs it.
For fresh databases of an app that adopted a module, declare a baseline (section 4). Undo:
`DELETE FROM softure.migrations WHERE module = '<id>' AND method = 'adopted'`.

**Tests:** `createTestDatabase(modules)` from `@softure-ai/db/testing` returns `{ db, client, close }`:
an in-memory PGlite with the ledger and the listed modules migrated (list the module and the
modules it depends on). Each module set is migrated once into a template and copied per call; a
broken migration throws naming the file. An app with its own migrations passes the same hooks,
`createTestDatabase(modules, { app: appMigrations })`, so module tables can reference app tables; the
template is cached per hook object, so import the shared object rather than writing hooks inline.

```ts
import { createTestDatabase } from "@softure-ai/db/testing";

const database = await createTestDatabase([notes()]);
afterEach(() => database.close());
```

**One connection.** PGlite has a single connection, so a query on `database.db` (or `database.client`) made
from inside one of its open transactions would wait for that transaction forever. `createTestDatabase` rejects such a
call at once with `PoolInsideTransactionError` (under drizzle, the `cause` of its query error), naming the cause:
pass the transaction's `db` to the code instead, e.g. `{ ...ctx, db: tx }`. On a real Postgres pool the same code
takes a second connection and works, but it reads outside the transaction and is not rolled back with it. Work that
does not run inside the transaction's callback still waits for the transaction and runs after it, as before.

**A template per run, not per file.** The template cache is module state, and Vitest isolates modules
per test file, so without more each test file migrates again (seconds per file). Add the global setup,
and every module set is migrated once per run and loaded from disk by every other file and worker:

```ts
// vitest.config.ts
export default defineConfig({ test: { globalSetup: ["@softure-ai/db/testing/global-setup"] } });
```

- The setup creates a temporary folder, names it in `SOFTURE_DB_TEST_TEMPLATES` for the workers, and
  removes it when the run ends. An app that sets the variable itself keeps its folder; that folder must
  not outlive a dependency upgrade, since the file names do not cover the PGlite or package version.
- A template on disk is named by a hash of what it is built from: the module ids and every file in their
  migration folders, each `drizzleAppMigrations` folder's files and ledger, `templateKey`, the baseline.
  Editing a migration gives a new template.
- An app hook other than `drizzleAppMigrations` is a function nothing can identify in another process: give
  it `templateKey` (change the key when its migrations change), or its template stays per file:
  `createTestDatabase(modules, { app: appMigrations, templateKey: "app-v12" })`.
- Two workers that need the same template at once may both build it; the file is written under a
  temporary name and renamed, so a reader sees the whole file or none.

**Build the templates before the workers start.** With the setup above, the first test files still build
the template: they start together, all miss it and migrate it in parallel inside a hook, which on a busy
machine (a pre-push hook, other gates running) can pass Vitest's 10 s `hookTimeout`. `createTemplateSetup`
builds it in the main process instead, so every file loads it from the folder. Give it the modules and
options the tests pass to `createTestDatabase`:

```ts
// tests/db-templates.ts
import { createTemplateSetup } from "@softure-ai/db/testing";
import { appMigrations, modules } from "./db-config.js";

export default createTemplateSetup(modules, { app: appMigrations });

// vitest.config.ts
export default defineConfig({ test: { globalSetup: ["./tests/db-templates.ts"] } });
```

- It gives the run its folder as the setup above does, so it replaces that entry. A folder already set is
  kept: several module sets get one setup file each, listed one after another.
- It rejects when the migrations fail, and when an app hook other than `drizzleAppMigrations` has no
  `templateKey` (its template could not be found by the workers).

**Reuse: a reset instead of a new copy.** A copy of the template costs ~0.4-0.6 s per call; most tests
only need empty tables. With `reuse: true`, `close()` returns the database to a pool, and the next call
gets it back reset to the template (a few milliseconds):

```ts
let database: TestDatabase;
beforeEach(async () => {
  database = await createTestDatabase([notes()], { reuse: true });
});
afterEach(() => database.close());
afterAll(() => closeReusedTestDatabases());
```

- Reset: session state discarded (`DISCARD ALL`: settings, temporary tables, prepared statements,
  listeners, advisory locks), every table emptied and the template's rows copied back (seed rows and the
  migration ledgers included), sequences set to the template's values, populated materialized views
  refreshed.
- A test that changed the schema (a table, column, index, constraint, function, trigger or enum value)
  or left a transaction open hands back a database that cannot be reset; the next call closes it and
  gets a fresh copy. Two databases open at the same time are never the same instance.
- The pool is module state: one per test file under Vitest's default isolation.
  `closeReusedTestDatabases()` in `afterAll` closes its idle databases.
- Seed rows, identity values and sequences come back exactly as a fresh copy has them. A test that
  counts on an exact id after inserts should read it, not assume it: PGlite's sequences resume past
  their logged values in every copy, with or without reuse.

**Statement counts.** The number of statements a page or a write sends is a property of the code, the same on every
machine, so a unit test can assert it where it cannot assert a duration. `recordStatements(database, run)` (a
`TestDatabase` or its drizzle `db`) records what `run` sends through the PGlite client, the one object every
statement passes through:

```ts
import { countStatements, recordStatements } from "@softure-ai/db/testing";

const log = await recordStatements(database, () => saveNote(database.db, input));
log.statements;    // every statement in order, the ones inside transactions included
log.inTransaction; // the statements sent on a transaction's own connection (savepoints included)
log.transactions;  // how many transactions were opened
expect(await countStatements(database, () => saveNote(database.db, input))).toBe(3);
```

- PGlite sends a transaction's `BEGIN` and `COMMIT` itself, so they are not in the log; a multi-statement `exec`
  counts as one. node-postgres counts them (`installStatementCounter` in `@softure-ai/testing/pg`), so a budget
  written with one counter is checked with the same one.
- A handle without a PGlite client throws instead of counting zero. Assert a floor next to the ceiling anyway: a
  count of 0 passes every ceiling.
- Assert that the count does not grow with the data (the same number for 3 and for 30 rows): it catches a loop that a
  fixed ceiling on a small fixture lets through.
- The client is put back when `run` settles, also when it throws. One recording per database at a time.

## 6. Environment variables

None read by the package. The app passes `DATABASE_URL` (or any variable) through
`database.url` in its config.

## 7. Switches

None.

## 8. Appearance

None.

## 9. Copy

None: no user-facing text. Command output and problem lines are English developer messages.

## 10. Hooks

`onApplied(step)` in `migrate` options, called after each committed file.

## 11. GDPR

No personal data. The ledger holds module ids, file names and checksums.

## 12. Limitations

- Forward only: there are no down migrations; each file states its rollback in its comment.
- A file cannot run outside a transaction (`CREATE INDEX CONCURRENTLY`, `ALTER TYPE … ADD VALUE`
  before Postgres 12).
- No lock timeout: a stuck runner holds the lock until its connection ends (visible in `pg_locks`).
  The session-level lock needs a direct connection or a session-mode pooler, not a
  transaction-mode PgBouncer.
- Adoption does not compare grants, comments, column order, row-level security policies or view
  bodies, and needs PGlite installed where it runs (also in an image that otherwise uses `pg`).
- The app table stubs of the reference carry no domains, extension types, views or functions: a
  module whose SQL needs one of those from the app cannot be adopted (`db.adopt_reference_failed`
  names the skipped stub objects).
- No cached connection for Next.js dev reloads yet; the Next adapter (identity ID-1, FD-7) adds it.
