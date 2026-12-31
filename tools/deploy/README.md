# @softure-ai/deploy

Deploy CLI for an app that runs on one VPS with Docker Compose. It holds the steps that do not change from app to
app; what describes one app (compose file, Traefik rules, Dockerfile) stays in the app
([docs/06](../../docs/06-fire-extraction-2.md), "Deploy: package or template").

```bash
npm install --save-dev @softure-ai/deploy
npx softure-deploy help
```

## Running the CLI

The bin is `softure-deploy`. Which command runs it depends on where you are:

- **Inside an app that depends on `@softure-ai/deploy`** (its repository, its CI jobs, its image): `npx softure-deploy
  <command>`. npm finds the bin in the app's `node_modules`, at the version the lockfile pins. The examples in this
  README that start with `npx softure-deploy` run there.
- **Anywhere else** (an operator's machine, a server, a folder without the package): the scoped package at a pinned
  version,

  ```bash
  npx --yes --ignore-scripts --package @softure-ai/deploy@<version> softure-deploy <command>
  ```

  `npx softure-deploy` outside such an app looks up an unscoped package named `softure-deploy`, which is not this
  one. The generated workflows and `deploy.sh` always use the scoped, pinned form.

The bin is one self-contained file: every dependency is bundled into it when the version is built, from SOFTURE/AI's
lockfile (issue #1971). Whatever versions npx resolves for the package's dependency ranges, the CLI never loads them,
so a production job or the server runs exactly the code of the pinned version; `--ignore-scripts` keeps their install
scripts from running too. The actions, the reusable workflows, the files `init` writes and `deploy.sh` run every `npx`
either pinned with `--ignore-scripts` or with `--no-install` (only what the app installed); the
`findUnpinnedNpx` guard of `@softure-ai/deploy/testing` checks an app's own files the same way.

## `softure-deploy env render`

Writes the production env file from the environment, for every variable the compose file requires.

```bash
softure-deploy env render [--compose=docker/prod/docker-compose.yml] [--out=.env.prod] [--from-json-env=<NAME>]... \
  [--min-length=<NAME>=<n>]...
```

- **Names come from the compose file:** every `${NAME:?…}` (refuses an unset or empty value) and `${NAME?…}`
  (refuses only an unset one) is required. `${NAME:-default}` and `${NAME-default}` are optional: written when the
  environment sets them to a non-empty value, left out otherwise (the compose default applies), so a runtime switch
  such as `ADMIN_EMAILS` reaches the server without blocking a release that does not set it. A name required anywhere
  in the file is required. Bare `${NAME}` (it also names what the server script sets, like `${TAG}`) and escaped
  `$${…}` are skipped, so the compose file stays the one list of what production reads.
- **Values come from the environment** (in CI: `env:` from the repository secrets). A missing name stops the
  command with every missing name listed; nothing is written.
- **Or from JSON objects:** `--from-json-env=APP_SECRETS` reads the variable `APP_SECRETS` as a JSON object of names
  and values (`toJSON(secrets)` in a workflow) and takes the values from it alone, not from the rest of the
  environment, so a host's `PATH` or `HOME` never lands in `.env.prod`. The flag repeats; a later object wins for a
  name both hold (`--from-json-env=APP_SECRETS --from-json-env=APP_VARS` puts variables over secrets). A value that is
  not a string is skipped like an unset one. An unset variable or one that is not a JSON object stops the command by
  its name; the missing names are listed with the objects they were looked up in.
- **Short secrets are refused:** `--min-length=AUTH_SECRET=32` (repeatable) stops the command when the value of
  `AUTH_SECRET` has fewer than 32 characters, naming the variable and the length only; nothing is written. A name the
  compose file does not use, or a spec that is not `NAME=<1-9999>`, is a usage error (exit 2). An optional name left
  unset is not checked. `deploy-app.yml` passes them from its `secret-min-lengths` input.
- **Values are never printed**, on success or on failure: the output names variables and counts only
  (`wrote 3 names (1 of 2 optional set) …`).
- The file starts with a comment (`# Written by softure-deploy env render …; do not edit on the server.`): it is
  rewritten on every release.
- The file is written with mode `0600`, through a temporary file and a rename. A value is written bare when compose
  reads it literally, else single-quoted (compose does not interpolate inside single quotes). A value with a newline
  or a single quote has no literal one-line form and is refused by name.

```yaml
# In a deploy job
- run: npx softure-deploy env render
  env:
    DATABASE_URL: ${{ secrets.DATABASE_URL }}
    AUTH_SECRET: ${{ secrets.AUTH_SECRET }}
# Or every secret and variable of the repository, variables over secrets (CodeQL flags toJSON(secrets) as
# excessive-secrets-exposure: the step sees every secret, so naming them, as above, is preferred)
- run: npx softure-deploy env render --from-json-env=APP_SECRETS --from-json-env=APP_VARS
  env:
    APP_SECRETS: ${{ toJSON(secrets) }}
    APP_VARS: ${{ toJSON(vars) }}
```

## `softure-deploy release-notes`

The release report between two tags, in Markdown, ready for a GitHub Release body.

```bash
softure-deploy release-notes [--to=HEAD] [--from=<tag>] [--match=<glob>] [--repo-url=<url>] [--locale=en] [--out=<file>]
                             [--roadmap=auto|<roadmap file>] [--body=<release body file>]
```

- **Range:** `--from` defaults to the nearest tag before `--to` that matches `--match` (a git glob, default `*`;
  `v*` or `app@*` when the repository has other tags). With no earlier tag the report starts at the first commit.
- **Source:** `git log --first-parent` only, no GitHub token. Each first-parent commit is one line:
  - a pull request when it is a GitHub merge (`Merge pull request #N from …`, title from the body), a squash merge
    or a merge commit ending in `(#N)` (`Merge <branch>: <title> (#N)` keeps only the title);
  - an "other commit" otherwise; base syncs (`Merge branch '…'`) are left out.
- **Links:** `--repo-url`, else `GITHUB_SERVER_URL/GITHUB_REPOSITORY` inside GitHub Actions, else none (plain `#N`
  and short SHAs).
- **Copy:** the `en` dictionary (`deployMessages`, English is the only built-in language), exported for apps that
  format the report themselves.
- **Roadmap items:** `--roadmap=<file>` adds a `### Roadmap items` table after the summary: the rows of the SOFTURE
  roadmap's `## At a glance` table whose status is `done_code` (on the main branch, waiting for this release), with
  their ID, change and outcome. A missing file fails; a release with no such row has no table.
  - `--roadmap=auto` (what a release workflow should pass) finds the roadmap itself: `context/foundation/roadmap.md`
    while it exists, else the roadmaps archived to `context/foundation/archive/<YYYY-MM-DD>[-N]-roadmap.md` since the
    previous tag (`--from`), oldest first and read as they are at `--to`. A roadmap closed before the release is
    found, a re-run or redeploy of that release finds it again, and a later fix-only release does not repeat its
    table. Finding none is no table, not a failure.
- **Inside a release body:** `--body=<file>` reads the release's current body (a missing file is an empty one) and
  writes the report between `<!-- softure-deploy:release-notes -->` and `<!-- /softure-deploy:release-notes -->`:
  replaced in place on a rerun, appended after the owner's text on the first run, the text around it kept. The
  result goes to `--out` or stdout, ready for `gh release edit --notes-file`.

```markdown
## v1.2.0 (2026-10-05)

Changes since v1.1.0: 2 pull requests, 1 other commits.

### Pull requests

- Trial ends at midnight ([#12](https://github.com/acme/app/pull/12))
- Export to CSV ([#11](https://github.com/acme/app/pull/11))

### Other commits

- fix: typo in the footer ([`0123456`](https://github.com/acme/app/commit/0123456…))

[Full diff](https://github.com/acme/app/compare/v1.1.0...v1.2.0)
```

## `softure-deploy release-report`

The deploy run's report in the same release body (DF-10): the pipeline status of the latest run and the history of
every deployment of the tag.

```bash
softure-deploy release-report --body=<release body file> --summary=deploy-report.json [--locale=en] [--out=<file>]
```

- **Input:** `--summary` is the `deploy-report.json` the `summary` job of `deploy-app.yml` uploads (version 1: tag,
  environment, image, digest, run URL, end time in UTC, each job's result and the server's `step|…`/`result|…`
  lines). Another shape fails with the field's name. `--body` is the release's current body; a missing file is empty.
- **Status:** between `<!-- softure-deploy:status -->` markers, `## Pipeline status`: one row per job with its result
  (✅ success, ❌ failure, ⛔ cancelled, ⏭️ skipped, ⏳ anything else) and the link to the run. Every run replaces it.
- **Deployments:** between `<!-- softure-deploy:deployments -->` markers, `## Deployments`: one row per run, the newest
  on top, the earlier rows kept byte for byte, so a rerun or a rollback adds a row. Columns: time (UTC), result
  (`deployed`, or `failed at <step>` from the server's `result|failed|<step>|…`), environment, image and digest, the
  backup file and the row counts before → after (`?` when the server stopped before counting again, `not counted` on
  a first release), the verify result and the run. A run whose deploy job was skipped writes the status only.
- **Order:** the sections stand in a fixed order whatever wrote them first: `release-notes`, status, deployments; the
  owner's text above them stays. Values from the summary are reduced to letters, digits and plain punctuation, so a
  `|`, a backtick or `<` cannot break the table.
- A GitHub Release body holds at most 125 000 characters; one row is about 300, so a tag reaches the limit after some
  300 runs, and the report's `gh release edit` then fails without touching the deploy.

## Database steps around a deploy

`backup`, `schema-guard` and `row-counts` read the database URL from `DATABASE_URL` (`--url-env=<NAME>` names
another variable). The URL is never printed; a driver error prints its message only. `schema-guard` and `row-counts`
connect with time limits (10 s to connect, 10 minutes per statement, 30 s per lock wait), so a lock held by a
migration running at the same time fails the step with a message instead of hanging it. A server `deploy.sh` runs
them in this order:

```bash
softure-deploy backup --dir=/srv/app/backups --keep=7                   # 1. dump, then retention
docker compose run --rm --no-deps app \
  npx softure-deploy schema-guard --migrations-dir=/app/softure-migrations   # 2. in the NEW image, before the switch
softure-deploy row-counts --tables=users,billing.subscriptions --out=counts-before.json   # 3.
docker compose up -d app && docker compose run --rm app node migrate.js  # 4. switch and migrate (the app's own)
softure-deploy row-counts --tables=users,billing.subscriptions --compare=counts-before.json  # 5.
```

**Without a connection (`--stdin`).** When the database publishes no port (Postgres reachable only on the compose
network), the CLI never connects: `pg_dump` and `psql` run in the database's own container and the CLI reads their
output. `schema-guard` and `row-counts` print the one statement they need with `--print-query`; `psql -At` runs it and
the JSON line it prints goes back on stdin. `init`'s `deploy.sh` does this with `database.access: "compose-exec"`.

```bash
exec_db() { docker compose exec -T postgres "$@"; }
exec_db pg_dump --format=custom -U postgres app | softure-deploy backup --stdin --dir=backups --keep=7
exec_db psql -At -U postgres app -c "$(softure-deploy schema-guard --print-query --app-ledger=drizzle.__drizzle_migrations)" \
  | softure-deploy schema-guard --stdin --migrations-dir=migrations --app-journal=journal.json
exec_db psql -At -U postgres app -c "$(softure-deploy row-counts --print-query --tables=users)" \
  | softure-deploy row-counts --stdin --tables=users --out=counts-before.json
```

### `softure-deploy backup`

```bash
softure-deploy backup [--dir=backups] [--prefix=db] [--keep=7] [--max-age-days=<n>] [--exclude-table-data=<a,b.c>]
                      [--exclude-derived] [--url-env=DATABASE_URL] [--pg-dump=pg_dump] | [--stdin]
```

- Runs `pg_dump --format=custom` (restore with `pg_restore`) into `<dir>/<prefix>-<UTC yyyymmddThhmmssZ>.dump`.
- **The password stays out of the process list:** the URL is split into libpq variables (`PGHOST`, `PGPASSWORD`, …)
  for `pg_dump`, and other `PG*` variables of the shell are not passed on. A URL query parameter without a libpq
  variable is refused by name.
- The dump is written with mode `0600` through a temporary file and a rename; a failed `pg_dump` leaves no file.
- **Time limits:** `pg_dump` waits at most 30 s for a table lock (`--lock-wait-timeout`), 10 s for the connection
  unless the URL sets `connect_timeout`, and is stopped after 60 minutes in all (`timeoutMs` of `createBackup`); each
  ends the backup as failed instead of holding the deploy.
- **Integrity:** the new file must start with the custom format's `PGDMP` header; otherwise it is removed and the
  step fails, before any retention.
- **Retention** runs only after a dump succeeded: the newest `--keep` dumps of `--prefix` stay, older ones of that
  prefix are removed and named in the output. With `--max-age-days=<n>` a dump whose name stamp is older than `n`
  days is removed too (one exactly `n` days old stays): a limit a privacy policy can promise ("deleted data leaves
  the backups within 30 days"). The newest dump is never removed. Other files in the folder are never touched.
- **Excluded rows:** `--exclude-table-data=auth_attempts,audit.ip_log` keeps those tables' definitions and drops
  their rows from the dump, for data that must not outlive its own retention (IP addresses of login attempts).
  `--exclude-derived` does the same for every table the database marks as derived (see `derived-tables` below);
  `deploy.sh` passes it.
- `pg_dump` must be at least the server's major version; `--pg-dump=<path>` picks another binary
  (`/usr/lib/postgresql/16/bin/pg_dump`).
- **`--stdin`:** keeps a custom-format dump `pg_dump` wrote elsewhere (in the database's container) instead of running
  one: the same file name, mode, header check and retention. The dump's own flags belong to that `pg_dump`, so
  `--url-env`, `--pg-dump`, `--exclude-table-data` and `--exclude-derived` with `--stdin` are a usage error.

### `softure-deploy derived-tables`

```bash
softure-deploy derived-tables [--less=<a,b.c>] [--url-env=DATABASE_URL | --stdin]
softure-deploy derived-tables --print-query
```

- A module lists the tables that hold derived rows only (rows any process can compute again: a result cache, a
  projection) in its manifest's `derivedTables` (`@softure-ai/core`), and `softure migrate` (`@softure-ai/db`) marks
  each with the table comment `softure:derived` (issue #2053). This command prints the marked tables of the database
  as one comma list (`jobs.derived_results,jobs.result_readers`, an empty line when none); with `--less=<list>` it
  prints that list without them instead.
- **Every backup leaves their rows out, with no deploy.json line:** `deploy.sh` reads the marks before each dump
  (`--exclude-derived`, or the list for `pg_dump` in the postgres service) and keeps the definitions, and
  `verify-backup` compares only the tables the restored copy does not mark (a dump keeps the comment).
- `--stdin` reads the snapshot of `psql -At -c "$(softure-deploy derived-tables --print-query)"` (compose-exec).
- `excludeTableData` stays for tables that are not derived (data with its own retention).

### `softure-deploy schema-guard`

```bash
softure-deploy schema-guard --migrations-dir=<dir> [--app-journal=<file> [--app-ledger=drizzle.__drizzle_migrations]]
                            [--url-env=DATABASE_URL | --stdin]
softure-deploy schema-guard --print-query [--app-ledger=<schema.table>]
```

Compares the new image's migrations (the folder `softure migrate --export-migrations <dir>` wrote in the build
stage) with the database's `@softure-ai/db` ledger `softure.migrations`, using the migrator's own rules
(`checkExportedMigrations`). It refuses, with one line per problem:

- an applied migration whose file in the image has another checksum (edited after it ran);
- an applied migration the image does not have (an older image, or an older `@softure-ai/db` for the ledger's own
  migrations): deploying it would run code against a schema it does not know;
- a new file numbered below one already applied (it would never run).

Otherwise it prints the files the deploy will apply, and the ledger modules the image does not hold (not enabled
there; the migrator leaves them alone). It takes no lock and writes nothing.

**The app's own migrations.** An app that also migrates with its own tool (drizzle) passes the image's journal:
`--app-journal=<file>` (drizzle's `meta/_journal.json`, copied out of the new image) is compared with the app ledger
(`--app-ledger`, drizzle's `drizzle.__drizzle_migrations` by default). When the database ran more migrations than the
journal lists, the image is older than the schema and the guard refuses it
(`drizzle.__drizzle_migrations: the image knows 41 migration(s), the database ran 42; …`); otherwise it prints both
numbers. A ledger table that does not exist yet counts as no migration run. `--app-ledger` without `--app-journal` is
a usage error.

**`--stdin`:** reads the ledgers from the JSON line `psql -At` printed for the statement of
`schema-guard --print-query` (with the same `--app-ledger` when the app journal is checked) instead of connecting.
The statement reads both ledgers in one query and copes with a database where either table is still absent.

**Where it runs:** wherever the folder and the database are both reachable. In the new image before the switch is the
simplest (`docker compose run --rm --no-deps app npx softure-deploy schema-guard …`; the image holds the folder and
joins the compose network). On the host it works after `docker cp` of the folder out of the new image.

### `softure-deploy row-counts`

```bash
softure-deploy row-counts [--tables=<a,b.c> | --config=deploy.json] [--out=<file>] [--compare=<file>]
                          [--url-env=DATABASE_URL | --stdin]
softure-deploy row-counts --print-query [--tables=<a,b.c> | --config=deploy.json]
```

```json
{ "database": { "rowCountTables": ["users", "orders", "invoices"] } }
```

- Counts the rows of each table (`table` or `schema.table`, lower snake case; the app's key tables, like
  `users`, `orders`, `invoices`) and prints one line per table.
- **Which tables:** `--tables`, or else `database.rowCountTables` of `deploy.json` (`--config` names another file),
  so the list lives with the app's other deploy settings. With `--tables` the file is not read; passing both flags is
  a usage error, and so is having neither the flag nor the list (exit `2`). An invalid file is exit `1` with its issues.
- A listed table the database lacks prints `absent` and is not an error, so a table can join the list in the
  release whose migration creates it.
- `--out` saves the counts as JSON (`{ "takenAt", "counts" }`, an absent table as `null`); `--compare` reads such a
  file and prints `before -> after (delta)`, or `absent -> <n> (created by this release)` for a table absent before.
  A table with fewer rows than before, not counted before, or absent now (`<n> -> absent`, also `absent -> absent`
  for a misspelled name) fails the step (exit 1); the deploy script decides whether that rolls the deploy back. `count(*)` reads every row: keep the list to the tables
  whose loss would matter.
- **`--stdin`:** reads the counts from the JSON line `psql -At` printed for the statement of `row-counts
  --print-query` with the same tables, instead of connecting; a snapshot that counts other tables is refused.

## `softure-deploy verify`

Checks a deployed app against the routes in its `deploy.json`, prints a table and exits `1` when a check fails.

```bash
softure-deploy verify <url> [--config=deploy.json] [--timeout=<ms>] [--concurrency=4] [--origin=<host>[:<port>]]
```

```json
{
  "$schema": "https://unpkg.com/@softure-ai/deploy/schema/deploy.schema.json",
  "verify": {
    "headers": { "strict-transport-security": "max-age=", "x-powered-by": null },
    "tlsMinDays": 14,
    "routes": [
      { "path": "/", "contains": ["<h1"], "excludes": ["Application error"] },
      { "path": "/pricing", "headers": { "content-type": "text/html" } },
      { "path": "/old-pricing", "status": 308, "redirect": "/pricing" },
      { "path": "/robots.txt", "contains": ["Sitemap:"] }
    ]
  }
}
```

- **A route** is a `path` (on `<url>`, which may carry a path prefix) with an expected `status` (default 200),
  `contains` and `excludes` body markers, a `redirect` target (a path or an absolute URL; needs a 3xx status) and
  `headers`.
- **The request:** `method` (default `GET`; also `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`), `body` (not
  with `GET` or `HEAD`) and `requestHeaders`, sent on top of verify's own: an unauthenticated `POST` that must answer
  401, a bot's `user-agent` that must get the page and not a CDN challenge, `accept: text/markdown`. `host`,
  `content-length`, `connection` and `transfer-encoding` are refused. A non-GET route runs on every verify, so make
  it one the app treats as a no-op or a check. The report names its method (`POST /api/mcp`).
- **Verify only what is public; everything public is in `publicPaths`** (issue #1435). `publicPaths` at the top of
  `deploy.json` lists the paths (prefixes) that must answer without a login: the health route, OAuth and MCP
  endpoints, unsubscribe links, webhooks; `["/"]` for a public app. `softure-host app add` makes each one a
  Cloudflare Access bypass, so verify's routes and the bypass list come from one list. A route that expects no
  redirect and gets one to a login (Cloudflare Access: `*.cloudflareaccess.com` or a `/cdn-cgi/access/` path; or a
  page whose last segment is `login`, `log-in`, `signin` or `sign-in`) fails with `/x is behind a login; list it in
  publicPaths or remove it from verify`, followed by the status and the target. To check that a private page sends
  visitors to the login, give the route that redirect (`"status": 302, "redirect": "/login"`).
- **Type, not only status:** a `content-type` header check (`"headers": { "content-type": "application/rss+xml" }`)
  catches a login page served with 200 where a feed or an image belongs.
- **Severity:** `"severity": "warn"` on a route prints a failed row as `WARN` and does not fail the run (a probe to
  report, not to block a release); `verify.originSeverity: "warn"` does the same for the `origin` row. The summary
  adds `, N warned`.
- **Statuses that only warn:** `"warnOn": { "status": [404] }` on a route reads a listed status as a `WARN` row and
  skips the route's other checks; every other mismatch keeps the route's severity. It fits a resource that exists
  only once a secret is configured: the Web Bot Auth key directory warns while it is a 404 and fails when a catch-all
  serves a `200 text/html` login page or the app answers 500. A listed status on a `forEach` source warns the same
  way. A `warnOn` status cannot be the route's own `status`.

```json
{
  "path": "/.well-known/http-message-signatures-directory",
  "warnOn": { "status": [404] },
  "headers": { "content-type": "application/http-message-signatures-directory+json" },
  "contains": ["Ed25519"]
}
```

- **Digest:** `"sha256": "sha256:<hex>"` (or the bare hex) on a route: the SHA-256 of the response's exact bytes must
  match.
- **Inside `<head>` and counts:** `"within": "head"` checks `contains`, `excludes` and `count` only between `<head>`
  and `</head>` (with a bot's `user-agent` in `requestHeaders`: "title and canonical are in the head an AI crawler
  gets"); `"count": { "Content-Signal:": 1 }` needs exactly that many occurrences.
- **Every sitemap entry, every index entry:** a route takes `forEach` instead of `path`.
  `{ "sitemap": "/sitemap.xml", "match": "/blog/" }` checks it for every `<loc>` whose path contains `match` (a urlset;
  point at the child sitemap, not a sitemap index). `{ "index": "/.well-known/agent-skills/index.json" }` checks it for
  every entry of a JSON index and compares each entry's `digest` with the served bytes; `items`, `url` and `digest`
  name other keys (defaults `skills`, `url`, `digest`; `"digest": null` checks no digest). The source is fetched with
  the route's request headers; each entry's path is requested on the verified URL's origin and gets its own row. An
  unreachable source, a status other than 200, an unreadable document or no entry is one failed row
  (`sitemap /sitemap.xml`).

```json
{ "forEach": { "sitemap": "/sitemap.xml", "match": "/blog/" }, "requestHeaders": { "user-agent": "GPTBot/1.3" }, "within": "head", "contains": ["<title>", "rel=\"canonical\""] }
```

- **Signed with Web Bot Auth:** `"webBotAuth": {}` on a route signs each of its requests (a `forEach` source and
  every entry included) the way `@softure-ai/agent-ready` signs the app's own: RFC 9421, Ed25519, `@authority` and
  `signature-agent` covered, tag `web-bot-auth`, five minutes of validity. `keyEnv` names the variable holding the
  seed (default `WEB_BOT_AUTH_PRIVATE_KEY`, base64url, what `agent-ready web-bot-auth key` prints) and `agent` the
  `Signature-Agent` origin whose key directory lists it (default the verified URL's origin). The key never goes in
  `deploy.json` or the report: an unset or malformed variable fails the route with the variable's name and sends
  nothing. `requestHeaders` cannot set `signature`, `signature-input` or `signature-agent` next to it. Run `verify`
  with the variable in its environment; `deploy-app.yml` and the deploy action pass it through `verify-env` (below).

```json
{ "path": "/", "webBotAuth": { "keyEnv": "WEB_BOT_AUTH_PRIVATE_KEY" }, "requestHeaders": { "user-agent": "ExampleBot/1.0" }, "excludes": ["Just a moment"] }
```

- **One host per run:** an app on two hosts (apex and `app.` subdomain) runs `verify` once per host, each with its
  own config.
- **Headers:** a value is text the header must contain, case-insensitive; a list of texts the value must all
  contain (`"link": ["rel=\"api-catalog\"", "rel=\"service-desc\""]`, `"cache-control": ["private", "no-store"]`),
  each reported as its own check in the route's row; `null` means the header must be absent. A value that only
  means something at a fixed position takes `{ "startsWith": "<text>" }`, anchored at the start of the value and
  case-insensitive too (`"signature-input": { "startsWith": "binding0=(\"@authority\";req)" }`); it may also be an
  item of a list. `verify.headers` applies to every route; a route's entry for the same name wins, the whole list
  with it.
- **Requests:** `GET` with `cache-control: no-cache`, redirects not followed, at most `--concurrency` at once
  (default 4), each within `verify.timeoutMs` (default 10000) or `--timeout`. A TLS, connection or timeout error
  fails that route with the reason; other routes still run.
- **Certificate:** with `verify.tlsMinDays` (1 to 365), `verify` opens one TLS connection to the URL's host, reads
  the certificate without sending a request and adds a `tls` row: days left, the expiry date (UTC) and the issuer.
  Fewer days than the minimum, a certificate not trusted for the host, a handshake error or an `http://` URL fail
  the row and the run. Behind Cloudflare the certificate seen is Cloudflare's edge one, which it renews itself; the
  check matters for an origin served directly (Traefik with ACME).
- **Origin behind a CDN:** with `--origin=<address>` (the server's own IP, port 443 unless given; `[v6]:port` for
  IPv6), `verify` opens one TCP connection to it, sends nothing, and adds an `origin` row. The row passes only when
  nothing answers: the connection times out (a firewall dropping it), is refused or cannot be routed. An accepted
  connection fails the row and the run, because direct HTTPS reaches the server around the CDN. An address that does
  not resolve fails too (nothing was checked). It is a TCP handshake, not an HTTPS request: an open origin whose
  certificate does not cover the IP still fails. The address is a command-line value, never in `deploy.json`, so it
  stays out of the repository. Pass the server's IP, not a name that resolves through the CDN.
- The schema is in [`schema/deploy.schema.json`](schema/deploy.schema.json) (`npm run schema -w @softure-ai/deploy`
  after changing `src/verify/schema.ts`). The route list is the app's; the package holds only the engine.
- The same file holds `database.rowCountTables`, the tables `row-counts` compares (see above),
  `database.verifyBackup`, how often `maintain` test-restores its backup (`weekly`, `daily` or `never`), and
  `releases.keep`, how many releases the server keeps ([Server cleanup](#server-cleanup)).

```text
Result  Status  Route     Detail
PASS    200     /         5 checks passed
FAIL    404     /pricing  status 404, expected 200; missing "Pricing"
PASS    -       tls       41 days left (until 2026-11-16), issuer Let's Encrypt
PASS    -       origin    203.0.113.7:443 no answer within 10000 ms (dropped)

verify: 2 routes at https://example.com, 1 passed, 1 failed; certificate passed; origin passed
```

## `softure-deploy smoke`

```bash
softure-deploy smoke https://example.com --tag=v1.4.0 --commit=<the tag's commit> --deployed-at=2026-10-29T15:00:00Z
```

Proves that production runs the release just deployed. The health route and `verify` pass for any build that
answers, so a stale container, a failed pull or a rolled-back compose project still looks green. `smoke` reads the
app's build info (the route of [`@softure-ai/ops`](../../modules/ops/README.md#build-info), default path
`/api/health/build`) with one `GET` and fails when:

- `release` is not `--tag` (or is `null`: the container has no `SOFTURE_RELEASE`, which init's compose file sets to
  the tag);
- `commit` is not `--commit` (a short build commit of 7 or more hex digits counts when it starts the tag's commit; a
  `null` commit fails, since the build did not set `SOFTURE_BUILD_COMMIT`);
- `startedAt` is older than `--deployed-at` minus `--tolerance-seconds` (default 60, for clock drift between the
  runner and the server): a deploy starts a fresh container, so an older process is not this release.

`--commit` and `--deployed-at` are optional; without them that check is not run. `--headers-file=<file>` sends one
`Name: value` header a line (an access proxy's service token), read from a file so no value is on the command line;
a bad line is named by its number. A redirect is not followed and anything but `200` with build info JSON fails.
`--timeout=<ms>` (default 10000) bounds the request. The output is a table like `verify`'s; exit code 1 names the
failed checks.

`--expect-file=<json>` adds the app's own build info fields (the route's `fields` option): a JSON object of field
names and the values they must equal, each text, a number, `true`, `false` or `null` (at most 50; names are a letter
or `_`, then letters, digits, `_` or `-`). Each field is one more row, named after it, after the build facts; it fails
when the field is missing or holds another value. Equality is strict, so the text `"12"` is not the number `12`.
`release`, `commit` and `startedAt` are refused in the file, since `--tag`, `--commit` and `--deployed-at` check
them. An app whose MCP tool list must match the tag's passes the version its build measured:

```bash
echo '{"toolListVersion": "a1b2c3", "toolCount": 12}' > expect.json
softure-deploy smoke https://example.com --tag=v1.4.0 --expect-file=expect.json
```

```text
Build info of https://example.com/api/health/build
Result  Check    Detail
PASS    release  release v1.4.0
FAIL    commit   commit 9f8e7d6, expected 0123456789abcdef0123456789abcdef01234567
FAIL    started  started 2026-10-28T09:00:00.000Z, before the deploy at 2026-10-29T15:00:00.000Z (tolerance 60 s): an old container answers
```

The deploy workflow and action run it after `verify` when `build-info-path` is set, with `build-info-expect` as the
expect file, and answer its result as the output `smoke-result` (**Deploy workflow**, below).

## `softure-deploy changelog`

```bash
softure-deploy changelog --out=lib/changelog.json   # before `next build`
```

Writes the finished items of the open roadmap (`context/foundation/roadmap.md`) and the newest archived ones
(`context/foundation/archive/<date>-roadmap.md`), `--roadmaps=<n>` files in all (default 2), as JSON: per roadmap its
path and the `done` and `done_code` rows of its `## At a glance` table (`done kodowo` counts as `done_code`), with the
item id, change id and status only, since the build info route is public. Without `--out` it prints the JSON. The app
passes the file to the build info route as its `changelog` provider, so production answers which items it carries.

```json
[{ "roadmap": "context/foundation/roadmap.md", "items": [{ "id": "AB-1", "changeId": "ab-login", "status": "done_code" }] }]
```

`--fields=<column>,...` copies more columns of the table into each item's `fields`, by the name given (header names
match in any case; at most 10, letters, digits, space, `_ . -`). The cell's text comes without markup; a roadmap whose
table lacks a column leaves that name out of its items. Only name columns that may be public.

```bash
softure-deploy changelog --fields=Findings --out=lib/changelog.json
# [{ "roadmap": "…", "items": [{ "id": "AB-1", "changeId": "ab-login", "status": "done", "fields": { "Findings": "F-3, F-7" } }] }]
```

## Deploy workflow

`SOFTURE/AI/.github/workflows/deploy-app.yml` is a reusable workflow that releases one app to its VPS. The app's
caller, [`examples/deploy.yml`](examples/deploy.yml) (the file `init` writes), calls it with `deploy: false` to check
and build, then runs the deploy action in a job of the `production` environment, which takes the app's secrets by name
(**One job per environment**, below); a single `uses:` line with `app-secrets` still works, but CodeQL
flags the expression that builds it. For the release tag, between them:

1. checks every input (tag, URL, paths, image, command word, port, timeout, release branch, build arguments) before
   anything runs, then refuses a tag whose commit is not on the release branch (`release-branch`, else the caller's
   default branch; commits only are fetched for it);
2. builds the image from the tag with `build-args` and pushes `<image>:<tag>` to GHCR (the only job with
   `packages: write`); with `prebuilt-image`, builds nothing and adds the tag to that image instead (below);
3. renders `.env.prod` with `softure-deploy env render` from the `app-secrets` JSON and the `app-vars` JSON over it,
   and stops when a build argument's name is in `.env.prod` with another value (the image and the runtime would
   disagree, and every write broke in an adopting app; only the name is printed). It packs `.env.prod` with the tag's server files (the
   compose file's folder, `server-script` as `deploy.sh`, `deploy-config` as `deploy.json`) and the job's own
   `GITHUB_TOKEN` as `.registry-token` into one gzip tar and sends that on stdin to the server's forced SSH command
   as `<remote-command> <tag>`, checking the host key against `ssh-known-hosts`. A symlink in the compose folder, or
   a file there named like one the server keeps (`.env.prod`, `.env.prod.prev`, `.registry-token`, `deploy.sh`,
   `deploy.json`, `.deployed-tag`, `.deploy.lock`, `backups`, `releases`), stops the run. The step fails unless the
   server's output holds the line `result|ok` (below), so a session cut halfway never reads as a release; the output
   stays in `$RUNNER_TEMP/deploy-output.txt` for the job;
4. waits until `<app-url><health-path>` answers 200, then runs `softure-deploy verify <app-url>` with the app's
   `deploy-config` read from the tag (only that file is checked out). A missing or invalid file fails the run;
   `deploy-config: ""` keeps the health route only. With the `origin-address` secret or `origin-address-var`, verify gets `--origin` too.
   With `verify-env`, verify gets those variables (below), and only verify does.
   With `build-info-path`, `softure-deploy smoke` then reads the app's build info and fails the run when production
   answers another release than the tag, another commit than the tag's (read from a checkout of the tag), or a
   process started before the deploy job sent the release (its `sent-at`). It writes `Smoke check: passed` or
   `Smoke check: failed` and the CLI's table to the job summary. `build-info-expect` (a JSON object of the app's own
   fields and their values, e.g. from an earlier job's output) is checked too (`--expect-file`). The workflow's output
   `smoke-result` is `passed`, `failed`, or `skipped` when the smoke check did not run (no `build-info-path`,
   `deploy: false`, or an earlier step failed), so a later job can gate on it:
   `if: needs.deploy.outputs.smoke-result == 'passed'`. The build job passes the tag's commit as the build
   argument `SOFTURE_BUILD_COMMIT` (so does `deploy-release-image.yml`, with its `ref`), which init's Dockerfile
   declares before `npm run build`; a caller's own `SOFTURE_BUILD_COMMIT` in `build-args` is refused.
5. whatever happened, uploads the run's facts as the artifact `deploy-report` (`summary` job, no permissions): each
   job's result, the image and its digest, and the server's `step|…`/`result|…` lines (`init`'s `deploy.sh` puts the
   backup's file name and the row counts on them).

| Input | Default | |
| --- | --- | --- |
| `tag` | required | release tag: the git ref built and the image tag |
| `app-url` | required | public base URL, `https://<host>[:port]` |
| `image` | `ghcr.io/<owner>/<repository>` | image name without a tag |
| `prebuilt-image` | none | an image already built and tested, `<image>@sha256:<64 hex>` in the `image` repository: not rebuilt, only tagged |
| `context`, `dockerfile` | `.`, `Dockerfile` | the build |
| `worker-dockerfile` | none | the job worker's own image (`init --worker-dockerfile`): built from `context` with the same build arguments and pushed as `<image>-worker:<tag>`; not with `prebuilt-image` or `e2e` |
| `compose-file` | `docker/prod/docker-compose.yml` | names the secrets to render; its folder ships to the server |
| `server-script` | `docker/server/deploy.sh` | the forced command, installed on the server as `deploy.sh` with each release |
| `environment` | none | GitHub environment of the deploy job |
| `secrets-from-environment` | `false` | removed in 0.4.0: `true` is refused (below) |
| `origin-address-var` | none | the `app-vars` entry holding the origin address, instead of the `origin-address` secret (below) |
| `remote-command` | `deploy` | first word for the forced command |
| `ssh-port` | `22` | |
| `health-path`, `verify-timeout-seconds` | `/api/health`, `300` | the health wait before verify |
| `build-info-path` | none | the app's build info route (`@softure-ai/ops`, e.g. `/api/health/build`): after verify, the smoke check (step 4); empty skips it |
| `build-info-expect` | none | the app's own build info fields and the values they must equal, a JSON object of text, number, boolean or null values (step 4); needs `build-info-path` |
| `deploy-config` | `deploy.json` | the routes `verify` checks, also shipped to the server; empty for the health route only |
| `deploy-cli-version` | this package's version | the CLI run from npm (`env render`, `verify`) |
| `release-branch` | the caller's default branch | the branch the tag's commit must be on |
| `build-args` | none | `NAME=value` lines baked into the image; public values only (they stay in the image's history) |
| `app-vars` | `{}` | JSON object of non-secret values, e.g. `toJSON(vars)`; rendered like secrets and over a secret of the same name, and not masked in logs (a secret `1` masks every `1`) |
| `secret-min-lengths` | none | `NAME=N` entries separated by spaces or newlines: `env render --min-length` for each, so a secret shorter than N stops the release before anything is sent |
| `registry-token` | `true` | send the deploy job's `GITHUB_TOKEN` (`packages: read`, valid until the job ends) for the server's pull |
| `e2e` | `false` | this repository's own end-to-end test (below); refused in any other repository |
| `deploy` | `true` | `false` stops after the build: no deploy, verify or summary job; the caller's own jobs run the deploy action with the `release` output (below) |
| `build` | `true` | `false` (with `deploy: false`, without `prebuilt-image`) runs the check job alone: `release` and `sha` within a minute, for a preflight and an image built next to the checks (**Fail fast**, below) |
| `guard-in-job` | `false` | `true` (with `deploy: false`) skips the check job: the build job validates the inputs and refuses a stray tag as its first steps and puts out `release` and `sha` itself, one billed job less per release; refused with `deploy: true` |

Outputs: `release` (below), `image` and `digest` (the build's), `worker-image` and `worker-digest` (with
`worker-dockerfile`, else empty), and `sha`, the full commit SHA of the tag (the check job
resolves it for the branch guard), e.g. `deploy-release-image.yml`'s `ref`.

Secrets, passed by name: `ssh-host`, `ssh-user`, `ssh-private-key`, `ssh-known-hosts` and `app-secrets` (a JSON
object such as `toJSON(secrets)`; names like `PATH`, `HOME`, `NODE_*` and `NPM_CONFIG_*` are refused, in `app-vars`
too) are required unless `deploy` is `false`; the check job names a missing one before anything is built (none is
`required: true` in the workflow, since a caller with `deploy: false` passes none). `origin-address`
is optional: the server's own address behind the CDN (the example passes `secrets.DEPLOY_ORIGIN_IP`), refused when
`deploy-config` is empty, and verify fails when it accepts a direct connection. A secret, not an input, so the address
is masked in the logs. `origin-address-var` names an `app-vars` entry with the address instead (e.g.
`DEPLOY_ORIGIN_IP` from `toJSON(vars)`, not masked); the check job refuses it next to the secret, or when `app-vars`
holds no text under that name. `verify-env` is optional too: a JSON object of text values by name (a secret such as
`{"WEB_BOT_AUTH_PRIVATE_KEY": "<base64 seed>"}`, for a route with `webBotAuth`) that the verify step exports for
`softure-deploy verify` alone, masking each value line by line. The check job refuses it when it is not such an object,
when `deploy-config` is empty, and any name the verify step or the runner sets itself (`APP_URL`, `DEPLOY_CONFIG`,
`DEPLOY_CLI_VERSION`, `ORIGIN_ADDRESS`, `ORIGIN_ADDRESS_VAR`, `APP_VARS`, `VERIFY_ENV`, `VERIFY_ENV_NAMES`, `PATH`,
`HOME`, `NODE_*`, `NPM_CONFIG_*`, in any case), naming the variable, never its value. The registry token pulls a package
the build job of the same repository pushed (its `org.opencontainers.image.source` label links it); for an image
elsewhere, set `registry-token: false` and log the server in.

**No whole secrets context (0.4.0, issue #476).** Neither this workflow nor the deploy action reads `toJSON(secrets)`
or a secret by a computed name (`secrets[inputs.name]`): either hands the runner every secret of the job, `github_token`
and the deploy key included, and CodeQL flags it (`actions/excessive-secrets-exposure`). `secrets-from-environment`,
which rendered from the deploy job's whole `secrets` context, is removed and `true` is refused with this hint; its
inputs `ssh-host-secret`, `ssh-user-secret`, `ssh-private-key-secret`, `ssh-known-hosts-secret` and `verify-env-secret`
are gone. Secrets kept in an environment reach the release through the deploy action, each by name (below). A caller
that builds `app-secrets` with `toJSON(secrets)` keeps working, but its own repository's scan flags that line; the
action's `secret-names` is the form without it, and the one [`examples/deploy.yml`](examples/deploy.yml) and `init`'s
caller use (issue #486).

**One job per environment (the deploy action).** `secrets: inherit` passes nothing to a workflow of another owner,
and a job with `uses:` cannot name an environment, so an app outside the SOFTURE organization cannot hand its
environment secrets to `deploy-app.yml` at all. Such an app, and any app with more than one environment (production
and dev, each with its own server and secrets), calls `deploy-app.yml` with `deploy: false` and deploys in its own jobs
with the composite action `SOFTURE/AI/.github/actions/deploy`, as in
[`examples/deploy-environments.yml`](examples/deploy-environments.yml):

1. the `build` job (`deploy: false`) checks the inputs, the tag's branch and the image, builds or tags it, and sets the
   workflow output `release`: one JSON object with the checked values (tag, `app-url`, `environment`, paths, port,
   timeout, `deploy-cli-version`, `build-args`, `secret-min-lengths`, `registry-token`, server files). With
   `deploy: false` the check job refuses every secret and the inputs only the deploy and verify jobs read
   (`origin-address`, `origin-address-var`, `e2e`): they belong to the action now;
2. each environment gets a job with `environment: <name>`, `permissions: { contents: read, packages: read }` and one
   step, the action with `release: ${{ needs.build.outputs.release }}`. That job's `secrets` and `vars` hold the
   environment's values over the repository's. The step's `env:` maps each secret the compose file uses by name
   (`DATABASE_URL: ${{ secrets.DATABASE_URL }}`) and `secret-names` lists those names, so with
   `app-vars: ${{ toJSON(vars) }}` they render that environment's `.env.prod` (switches go in the environment's
   variables), and the `DEPLOY_SSH_*` secrets reach that environment's server. No step sees a secret the app does not
   name. The environment's deployment policy and reviewers apply to this job.

The action runs the same steps as the workflow's deploy and verify jobs (the workflow itself runs this action from its
own commit): render and pack, send over SSH with the host key checked, wait for the health route, `softure-deploy
verify` with the tag's `deploy-config`, then the `deploy-report` artifact and the cleanup of every key and `.env.prod`.

| Action input | Default | |
| --- | --- | --- |
| `release` | required | the `release` output of the `deploy: false` call; refused unless it holds every checked value |
| `ssh-host`, `ssh-user`, `ssh-private-key`, `ssh-known-hosts` | none | the environment's SSH values, e.g. `secrets.DEPLOY_SSH_HOST` |
| `secret-names` | none | names of the app's secrets the step's `env:` holds, separated by spaces or newlines; only these are read, and only the compose file's names land in `.env.prod`. An empty value counts as unset. Refused: a name the runner owns (`PATH`, `HOME`, `CI`, `NODE_*`, `NPM_CONFIG_*`, `GITHUB_*`, `RUNNER_*`, `ACTIONS_*`, `INPUT_*`), one the render step sets itself (`COMPOSE_FILE`, `APP_VARS`, …), a repeat, or `secret-names` next to a non-empty `app-secrets` |
| `app-secrets` | `{}` | a JSON object of secrets by name, the form before `secret-names`; `toJSON(secrets)` still works (a runner name such as `NODE_AUTH_TOKEN` is left out and named), but hands every secret to the runner and is flagged by CodeQL |
| `app-vars` | `{}` | `toJSON(vars)`, rendered over a secret of the same name |
| `app-url`, `environment` | the `release` values | a second environment's URL (the verify target) and name (the report) |
| `origin-address` | none | the server's own address behind the CDN, e.g. `vars.DEPLOY_ORIGIN_IP` |
| `verify-env` | none | the JSON object for verify only, e.g. `secrets.DEPLOY_VERIFY_ENV`, checked by the rules above |
| `health-status` | `200` | the status the health wait counts as up; the first answer counts (a redirect is not followed), so `302` passes a host whose access proxy sends every request to its sign-in |
| `health-headers` | none | request headers of the health wait only, one `Name: value` line each (e.g. `CF-Access-Client-Id` and `CF-Access-Client-Secret` of a Cloudflare Access service token from secrets); each value is masked and curl reads them from a file only the runner's user can read. A line that is not `Name: value` is refused by its number |
| `build-info-path` | none | the app's build info route: after verify, `softure-deploy smoke` with the tag, the tag's commit and the deploy time (step 4 above); empty skips it |
| `build-info-headers` | none | request headers of the smoke check only, in the form and with the masking of `health-headers` (the CLI reads them from a file) |
| `build-info-expect` | none | the app's own build info fields and their expected values as a JSON object, handed to the CLI as `--expect-file`; refused without `build-info-path` |
| `deployed-at` | this step's send | when the release was sent (ISO 8601), e.g. `needs.deploy.outputs.sent-at` of a job that sent it; with neither, the start time is not checked |
| `send`, `verify`, `report` | `true` | each part on its own; `report: false` for every environment but one, since a run holds one `deploy-report` artifact |
| `preflight` | `false` | `true` (with `send`, `verify` and `report` all `false`, else refused) checks the deploy's prerequisites and stops: the SSH values, and `.env.prod` rendered from the step's secrets (the required names, `secret-min-lengths`, the `build-args` agreement), then deleted (**Fail fast**, below) |

Before every send, and in a preflight, the step "Check the SSH secrets" names each SSH input that is empty, a host or
user that is not one, a key `ssh-keygen -y` cannot read without a passphrase, and known hosts with no line for the host
(`[host]:port` off port 22). It never connects, since the server's forced command would deploy, and never prints a
value. The action's outputs are `server-lines` (the server's step lines), `sent-at` (when the send started, UTC),
which a later job passes back as `deployed-at`, and `smoke-result` (`passed`, `failed`, or `skipped` when the smoke
check did not run), which a later step or job gates on.
| `image`, `digest` | none | the build job's outputs, for the report |

`deploy-report.yml` then runs after the environment that reports, as in the example. Pin the workflow and the action
to the same commit (below): the action reads the `release` object that commit's workflow writes.

**A tested image (`prebuilt-image`).** An app whose own pipeline builds the image and runs its tests against it
passes that image by digest, so production runs the bytes the tests saw rather than a second build of the same tag.
The check job accepts only `<image>@sha256:<digest>` with the repository of `image` (a tag could move between the
tests and the release; another repository would make the server pull something else); the build job skips the
checkout and the build, adds `<image>:<tag>` to exactly that manifest with `docker buildx imagetools create` and stops
when the tag then names another digest. The server pulls the tag as before, and the report's digest is that one.
`build-args` do not apply (the image is built already; their comparison with `.env.prod` still runs), and `e2e` with
it is refused. The workflow runs once this package is on npm.

**Which ref callers pin.** A caller's `uses:` names SOFTURE/AI's workflows at a ref. Pin the commit SHA of the
package's release tag `deploy@<version>`, the version the app's `deploy.sh` runs: the workflows at that commit default
`deploy-cli-version` to the same version, and a SHA never moves. Print it with
`git ls-remote https://github.com/SOFTURE/AI 'refs/tags/deploy@0.2.1^{}'` (the `^{}` peels the annotated tag to its
commit) and write it in place of `master` in each `uses:` line, the deploy action's included. `init` writes it for
you: a published CLI carries the commit of its own release tag and pins every caller to it; `--workflows-ref=<sha>`
pins another commit, and `--workflows-ref=master` (asked for by name only) calls the moving branch. `deploy-app.yml` checks out its own commit (`job.workflow_repository`, `job.workflow_sha`) to run the
action, so a caller needs no extra checkout. The
examples call `master`, which works but follows every merge. There is no moving `deploy-workflows-v1` tag.

### Release report

[`deploy-report.yml`](../../.github/workflows/deploy-report.yml) is the caller's last job (`needs: [build, deploy]`,
`if: always() && needs.build.result == 'success'`, see [`examples/deploy.yml`](examples/deploy.yml)). It reads the
`deploy-report` artifact of the same run and the tag's GitHub Release body (`gh release view`), runs `softure-deploy release-report` and writes the body
back (`gh release edit`): the pipeline status replaced, a deployment row added on top. It is a workflow of its own
because editing a release needs `contents: write`, which the caller grants to this job only; inside `deploy-app.yml`
every job would have needed it. One report per tag runs at a time, so two runs never drop each other's row. A tag
without a release gets no report (a notice), and a failed report never turns the run red (`continue-on-error`).
Inputs: `tag` (required), `locale` (`en`, the only built-in language), `deploy-cli-version`, `node-version`, `e2e` (below).

### Cut a release

`SOFTURE/AI/.github/workflows/deploy-cut-release.yml` turns one *Run workflow* into a release and its deploy, so an
agent that cannot push tags (a cloud session) can start one as a `workflow_dispatch`, and the owner can from the
Actions tab. The app's second caller is `.github/workflows/release.yml`, which `init` writes (the same file as
[`examples/release.yml`](examples/release.yml), for an app that ran `init` before it did: `workflow_dispatch` with an
optional `description`, `permissions: contents: write, actions: write`). Started on the default branch, it:

1. refuses any other ref, and invalid inputs, with one `::error::` line each;
2. picks the next free tag `<tag-prefix><YYYY.MM.DD>` in `timezone`, then `-2`, `-3`, … (existing tags from the API,
   no checkout);
3. creates the GitHub Release on the dispatched commit (`github.sha`), the `description` above GitHub's generated
   notes;
4. runs `gh workflow run <deploy-workflow> --ref <tag> -f tag=<tag>`. A release created with `GITHUB_TOKEN` starts no
   other workflow, so `release: published` in `deploy.yml` does not fire and this step is what deploys. The deploy
   workflow needs a `workflow_dispatch` input `tag`, as [`examples/deploy.yml`](examples/deploy.yml) has.

| Input | Default | |
| --- | --- | --- |
| `description` | empty | markdown above the generated release notes |
| `tag-prefix` | `v` | text before the date |
| `timezone` | `UTC` | IANA zone whose date names the tag (`Europe/Warsaw` for a Polish day) |
| `deploy-workflow` | `deploy.yml` | the deploy caller started on the tag; empty cuts the release only |

Outputs: `tag`, `sha`. One run per repository at a time (`concurrency`, not cancelled). Semver tags are out of its
scope: packages keep their own release workflow.

### Release checks

`SOFTURE/AI/.github/workflows/deploy-release-checks.yml` holds the checks every app ran in its own YAML before a
release, and on its pull requests. Its jobs:

1. `prepare` resolves the commit the other jobs check out and builds the shard list. With a `tag`, the tag must match
   `tag-pattern` (the `vYYYY.MM.DD` tags `deploy-cut-release.yml` cuts, `-2`, `-3` on a busy day) and its commit must
   be on the release branch (`release-branch`, else the caller's default branch; commits only are fetched). Without a
   tag and with one shard, which is how a pull request runs it, `prepare` is skipped (every job is billed at least a
   minute) and the other jobs check out the caller's own commit.
2. `static` installs (`install-command`) and runs `static-command`: the type check and lint. A Next app runs
   `next typegen` first, since a fresh checkout has no generated route types; `init`'s caller does. With
   `static-cache-paths` it keeps those files between runs (below).
3. `unit` installs and runs `test-command` once per shard, `shards` jobs in parallel (1 to 20, 60 minutes each), with
   `SHARD_INDEX` (from 1) and `SHARD_COUNT` set; the default `npm test -- --shard="$SHARD_INDEX/$SHARD_COUNT"` suits
   Vitest.

Every job checks the inputs first (one `::error::` line each), with the same step. Every job reads the repository only (`contents: read`), so a pull request's caller grants nothing more. The image is
built by `SOFTURE/AI/.github/workflows/deploy-release-image.yml`, a separate workflow: one job `build` (the only one
with `packages: write`) checks out `ref` (a full commit SHA, the checks' `sha` output), pushes `<image>:sha-<sha>` to
GHCR and outputs `prebuilt-image`, `<image>@sha256:<digest>`, the form `deploy-app.yml`'s `prebuilt-image` takes. The
release tag is then added to exactly the bytes the checks passed. Its inputs besides `ref` are `image`, `context`,
`dockerfile`, `build-args` and `sparse-checkout`, as in `deploy-app.yml`.

| Input | Default | |
| --- | --- | --- |
| `tag` | empty | the release tag; empty checks the caller's commit |
| `tag-pattern` | `^v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(-[0-9]+)?$` | extended regular expression the tag must match |
| `release-branch` | the default branch | the branch the tag's commit must be on |
| `node-version`, `cache` | `22`, `npm` | `actions/setup-node`; `cache: ""` for none |
| `install-command` | `npm ci` | before `static` and each shard |
| `static`, `static-command` | `true`, `npx --no-install tsc --noEmit && npm run lint --if-present` | |
| `unit`, `test-command`, `shards` | `true`, `npm test -- --shard="$SHARD_INDEX/$SHARD_COUNT"`, `1` | |
| `fail-fast` | `false` | a red unit shard cancels the other shards (a release; a pull request sees every red shard) |
| `static-cache-paths` | empty | files `static` keeps between runs, one path or glob per line inside the checkout |
| `sparse-checkout` | the whole commit | non-cone checkout patterns for every job |
| `guard-in-job` | `false` | `true` skips `prepare` for a tag (unless it builds the list of several unit shards): `static` and `unit` check the tag and its branch themselves before their checkout, one billed job less |

**One job less per call.** Every job is billed at least a whole minute and starts its own runner, so `prepare`, whose
work takes seconds, costs a minute per release. With `guard-in-job: true` the same steps run at the start of `static`
and `unit` (with one shard or `unit: false`; several shards still need `prepare` for their list): a stray tag still
fails before anything of the app is checked out or installed, only after that job's runner started.
`deploy-app.yml` takes the same input for its `check` job in a call with `deploy: false` (**Fail fast**, below).

Output: `sha` (the caller's commit when there was no tag). The commands are the app's own and run with `bash -e -c` from `env:`, never interpolated.

**On pull requests.** `init` writes `.github/workflows/checks.yml` (the same file as
[`examples/checks.yml`](examples/checks.yml)): `static` on every pull request; the unit tests, which cost the most
Actions minutes, on *Run workflow* or with the label `run-tests`.

**A warm static job.** `tsc --noEmit` and type-checked ESLint start from scratch in a fresh checkout. A command that
writes caches, with `static-cache-paths` naming them, reuses the last run's work (`actions/cache`, one entry per
commit, restored from the newest entry of the same lockfile, saved only when `static` passes; a stale entry only
costs a cold run):

```yaml
    with:
      static-command: npx --no-install next typegen && npx --no-install tsc --noEmit --incremental && npx --no-install eslint --cache --max-warnings 0 .
      static-cache-paths: |
        .eslintcache
        **/*.tsbuildinfo
```

**Before a deploy.** In the deploy caller, `checks` and `image` jobs ahead of `deploy` make the release deploy only
the image the checks passed (the caller's top-level `permissions` already grant `packages: write`). The shortest form
is below; **Fail fast** shows the same pipeline that stops at its first red part:

```yaml
jobs:
  checks:
    uses: SOFTURE/AI/.github/workflows/deploy-release-checks.yml@<sha>
    with:
      tag: ${{ github.event.release.tag_name || inputs.tag }}
      static-command: npx --no-install next typegen && npx --no-install tsc --noEmit && npm run lint --if-present
      shards: 4

  image:
    needs: checks
    uses: SOFTURE/AI/.github/workflows/deploy-release-image.yml@<sha>
    with:
      ref: ${{ needs.checks.outputs.sha }}

  deploy:
    needs: image
    uses: SOFTURE/AI/.github/workflows/deploy-app.yml@<sha>
    with:
      tag: ${{ github.event.release.tag_name || inputs.tag }}
      prebuilt-image: ${{ needs.image.outputs.prebuilt-image }}
      # ...the rest as before
```

### Fail fast

A release pipeline (checks, image, integration, deploy) whose parts run in parallel keeps paying for every job after one
part has failed: GitHub Actions has no fail-fast across jobs, and a red image does not stop four unit shards. And a
deploy that finds a missing SSH secret at its last step has spent the whole pipeline first. In an adopting app, 7 of 10
release attempts failed and took about 75% of the release minutes (issue #628).
[`examples/deploy-pipeline.yml`](examples/deploy-pipeline.yml) is the deploy caller that avoids both, with every gate
kept:

1. `release` calls `deploy-app.yml` with `deploy: false` and `build: false`: within a minute it has checked the inputs
   and the tag's branch and puts out `release` and `sha`.
2. `preflight`, a job in the deploy's environment with the deploy's secrets, runs the deploy action with
   `preflight: true` (and `send`, `verify`, `report` false): the SSH values and `.env.prod` are checked while the long
   jobs have only begun. With required reviewers on the environment, this job asks for an approval too.
3. `static` (`unit: false`) and `unit` (`static: false`, `fail-fast: true`) are two calls of
   `deploy-release-checks.yml`, and `image` builds `sha` next to them.
4. `tested` (below) says whether the tag's code already passed the unit suite on its pull request; `unit` runs only
   when it did not.
5. `build` (`prebuilt-image`) needs all of them, each by its result: a `unit` skipped because `tested` said so counts as
   passed, one skipped because a job it needs failed does not. `deploy` and `report` follow as in `examples/deploy.yml`.
6. One watcher job per part, `needs: <part>`, `if: failure()`, `permissions: { actions: write }`, calls
   `SOFTURE/AI/.github/workflows/deploy-cancel-run.yml`, which cancels the run through the runs API (a second
   watcher that finds the run cancelled already only warns). One per part, because a job that needs several waits for
   the slowest of them; `failure()` also fires for a failed ancestor, so a red `release` stops the run too. Nothing
   after `build` is watched, so a running deploy is never cancelled halfway. An integration part gets a watcher the
   same way.

Cancelling takes `actions: write`, which stays in the watchers: `deploy-release-checks.yml` keeps `contents: read`,
since a pull request's caller grants nothing more (a called job may not ask for more than its caller grants, whatever
its `if`). The `static` call and the `build` call set `guard-in-job: true`, so neither pays a guard job of its own
(issue #1375); `release` keeps its check job, which is the whole call, and `unit` keeps `prepare` for its shard list.

### Skip a suite the pull request passed

A tag usually holds exactly the code of the last merged pull request plus workflow artifacts under `context/`, yet the
release runs the whole unit suite again minutes after that pull request passed it; in an adopting app that was about
160 runner minutes a week (issue #1373). `SOFTURE/AI/.github/workflows/deploy-tested-tree.yml` tells the release when
skipping is safe. Its one job, `compare`, reads the API only (nothing is checked out):

1. it resolves `tag` to its commit and reads that commit's own latest check runs: when every line of `check-names`
   matches a run there and every matching run succeeded (a release gate run on the release branch before the tag was
   cut), the answer is `"true"` at once; otherwise it goes on to the pull requests;
2. it lists the pull requests merged into `release-branch` (else the default branch), newest first; those whose merge
   commit is in the tag's history are the ones the tag holds (one merged after the tag was cut is passed over), at most
   5;
3. it compares the tag's tree with the tree of the last pull request's newest commit (mode, blob and path of every
   file), leaving out the folders `ignore-prefixes` names (one per line, each ending in `/`; default `context/`, empty
   compares everything). This holds for merge, squash and rebase merges alike: a pull request's checks run on its
   head merged into the base of that moment, and code the base had then and the head lacked is on the release branch
   too, so the trees would differ;
4. it reads that commit's latest check runs: every line of `check-names` (a name or a glob, e.g. `checks / unit *`
   for the shards of `examples/checks.yml`) must match at least one run, and every matching run must have succeeded.
   One name can have several runs on a commit (two workflow runs for one push: two events, or a run its concurrency
   group cancelled): that name passed when one of its runs succeeded and every other one was only `skipped` or
   `cancelled`. A failed, timed-out or running run of the name still means "not tested", and so does a name whose
   runs were all skipped or cancelled. The tag's own commit in step 1 is read by the same rule;
5. when the newest commit fails step 3 or 4 (a last push that changed only ignored folders, whose suite the pull
   request's checks skipped, or a push still red), it tries the pull request's 10 earlier commits, newest first, with
   the same two steps, and takes the first that passes both. An API failure or a truncated tree stops the search;
6. when the last pull request has no such commit (it changed only ignored folders, an archive or the roadmap state, and
   ran no named check), it goes on to the older pull requests the tag holds, newest first, with steps 3 to 5, but only
   while the older pull request's merge commit still has the tag's tree outside the ignored folders: newer code than
   that pull request means its checks never saw the tag's code. A merge commit that differs or cannot be read stops the
   walk.

Output `tested` is `"true"` only then. Any doubt answers `"false"` with a notice naming the last pull request's reason,
and the job stays green: an API failure, a tree too large for one answer, a file that differs, a missing, skipped, red
or running check, no merged pull request. Only invalid inputs fail it. Outputs `pull-request` and `head-sha` name what
was compared (`head-sha` is the commit that passed on `"true"`, the tag's own commit included, where `pull-request` is
empty; else the last pull request's newest commit).

A release gate pays off this way: an app that runs its full checks on the release branch's head (`workflow_dispatch`)
right before it cuts the tag gets the release's unit suite skipped on that very commit.

```yaml
  tested:
    permissions:
      contents: read
      pull-requests: read
      checks: read
    uses: SOFTURE/AI/.github/workflows/deploy-tested-tree.yml@<sha>
    with:
      tag: ${{ github.event.release.tag_name || inputs.tag }}
      check-names: checks / unit *

  checks:
    needs: tested
    uses: SOFTURE/AI/.github/workflows/deploy-release-checks.yml@<sha>
    with:
      tag: ${{ github.event.release.tag_name || inputs.tag }}
      unit: ${{ needs.tested.outputs.tested != 'true' }}
      shards: 4
```

A separate workflow, not an input of `deploy-release-checks.yml`: reading pull requests and check runs takes
`pull-requests: read` and `checks: read`, which a pull request's caller of the checks does not grant. A pipeline with a
call of its own for the unit shards (`static: false`, as in **Fail fast**) skips that job with
`if: needs.tested.outputs.tested != 'true'` instead, since a call with both `static` and `unit` false is refused, and
its `build` names every result it needs ([`examples/deploy-pipeline.yml`](examples/deploy-pipeline.yml)). The
pull requests' unit checks have to run for this to pay off: with `examples/checks.yml`, a pull request without the
`run-tests` label has no unit run, and its release runs the suite.

### Runner

Every job of the reusable workflows (`deploy-app`, `deploy-release-checks`, `deploy-release-image`,
`deploy-integration`, `deploy-report`, `deploy-cut-release`, `deploy-release-notes`, `deploy-cancel-run`,
`deploy-tested-tree`, and the blog's `blog-links`) runs on the runner the input `runs-on` names (issue #670). The input is JSON: one label, or an
array of labels a runner must all carry. The default, `'"ubuntu-latest"'`, keeps a caller that passes nothing on
GitHub's hosted runner.

```yaml
  checks:
    uses: SOFTURE/AI/.github/workflows/deploy-release-checks.yml@<sha>
    with:
      runs-on: '["self-hosted","linux"]'
```

Each job checks the value first and refuses, naming `runs-on`, an object, an empty array, an empty label or a number.
A value that is not JSON at all never reaches that check: GitHub reads `runs-on` before the job has a runner and
fails the job with its own error on the `runs-on` line. One value covers every job of a workflow; a caller that
wants some jobs elsewhere calls the workflow twice or keeps those jobs in its own file.

A self-hosted runner has to provide what the hosted image has and the jobs use:

- Docker with buildx (the image build, the integration stack, the end-to-end server);
- passwordless `sudo`, or Playwright's system dependencies installed beforehand, since `playwright install --with-deps`
  calls `apt-get`;
- a clean state between jobs: containers, networks and volumes a job leaves behind stay on the machine; use ephemeral
  runners, or clean them up in the runner's job hooks;
- a workspace the job can empty. A runner keeps one work directory per repository between jobs, and a sparse checkout
  an earlier job left there outlives the next full checkout: actions/checkout exits 0 with only the sparse files (e.g.
  only `package.json`, so `setup-node` finds no lock file; issue #687). Every job of these workflows that checks out
  therefore empties `$GITHUB_WORKSPACE` first (step "Empty the workspace"), and fails, naming the workspace, when a
  file there belongs to another user (a container's volume). The app's own jobs on the same runner need the same: an
  ephemeral runner, or a job-started hook (`ACTIONS_RUNNER_HOOK_JOB_STARTED`) that runs
  `find "$GITHUB_WORKSPACE" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +`;
- `bash`, `git`, `curl` and `tar`, as on any runner the actions run on;
- an SSH client (`ssh`, `ssh-keygen`) for the deploy job.

The GitHub CLI is not required (issue #686). The jobs that call `gh` (`deploy-cut-release` → `cut`, `deploy-report` →
`report`, `deploy-release-notes` → `notes`, `deploy-cancel-run` → `cancel`, `deploy-integration` → `record`,
`deploy-tested-tree` → `compare`) run the
step "Set up the GitHub CLI" after the runner check (and after "Empty the workspace" in a job that checks out). A runner
that has `gh` uses its own and the step does nothing; on one without it the step downloads GitHub CLI 2.103.0 for Linux
x64 or arm64 from its GitHub release, checks the archive against the SHA-256 pinned in the workflow, unpacks it into
`$RUNNER_TEMP` for that job only and puts it on `PATH`, with no `sudo` and no change to the machine. The runner must
reach `github.com` for that. Any other platform (macOS, Windows, 32-bit ARM), a missing `curl` or `tar`, a failed
download or a checksum that does not match fails the step with a message that names the cause; install `gh` on such a
runner instead. An app's own steps that call `gh` (its release notes, say) do not get this step: on a self-hosted runner
they install `gh` themselves.

Never use a self-hosted runner for a public repository: a pull request from a fork runs its own code on the machine,
with whatever that machine can reach, and a non-ephemeral runner keeps what it left there for the next job.

### Edit release notes

`SOFTURE/AI/.github/workflows/deploy-release-notes.yml` replaces the body of one release: an agent's cloud session
cannot edit a release through the API, but it can start a `workflow_dispatch`, and the owner can from the Actions tab.
`init` writes the caller `.github/workflows/release-notes.yml` (the same file as
[`examples/release-notes.yml`](examples/release-notes.yml): `workflow_dispatch` with the required inputs `tag` and
`body`, `permissions: contents: write`). The job refuses an invalid tag and an empty body, then runs
`gh release edit <tag> --notes-file <file>` with the body written to the file byte for byte. With `keep-report: true`
(the caller's default; the reusable workflow defaults to `false`) `body` is only the owner's text: the job appends the
current body from its first `<!-- softure-deploy:` marker on, unchanged, after a blank line, so the sections
`release-notes` and `report` wrote survive. A body that itself carries such a marker is refused, and a release without
one is replaced whole. With `keep-report: false` it replaces the whole body; edit the release's current text and pass
all of it.

### End-to-end test

[`.github/workflows/e2e-deploy.yml`](../../.github/workflows/e2e-deploy.yml) calls `deploy-app.yml` from the same
commit with `e2e: true` for the example app, on every pull request that touches the workflow or `tools/deploy/`, on
`master` and on demand. On that path:

- `build` builds the example app's image (`examples/next-app/Dockerfile`) without the GHCR login and without a push,
  and hands it to `deploy` as the artifact `deploy-e2e-image`;
- `deploy` builds this CLI from a full checkout of the tag instead of running the npm version, and
  [`e2e/start-server.sh`](e2e/start-server.sh) sets up its own runner (Ubuntu with Docker, cron and flock) as the
  server: the image goes into a registry on `localhost:5000` (the e2e app's image name), the compose file's Docker Hub
  images come from `mirror.gcr.io`, a certificate for `deploy-e2e.example.com` signed by a CA of the run waits in
  Traefik's ACME store (so Traefik never asks Let's Encrypt) and the name points at `127.0.0.1`, and `sshd` binds
  fresh keys to the forced command [`e2e/server/forced-command.sh`](e2e/server/forced-command.sh). The send step runs
  the production `ssh` command (host key checked) against it. The forced command first records the command line, the
  archive's files, their SHA-256, the mode of `.env.prod` and its names (never a value) with
  [`e2e/server/record.sh`](e2e/server/record.sh), uploaded as the artifact `deploy-e2e-received`, then runs the tag's
  `deploy.sh` from `/srv/softure-example/` unchanged: pull (logged in with the release's `.registry-token`, which the
  local registry accepts unchecked), backup, schema guard, switch, cron, `result|ok`. Its
  `npx @softure-ai/deploy@0.0.0` (the e2e app's pinned version, never published) is answered by
  [`e2e/server/bin/npx`](e2e/server/bin/npx) with the CLI built from the tag;
- `verify` would run on another runner, away from the stack, so `deploy` runs its two steps itself: the wait for
  `/api/health` and `softure-deploy verify https://deploy-e2e.example.com` with the e2e app's `deploy.json`, trusting
  the run's CA through `NODE_EXTRA_CA_CERTS`.

The caller's `report` job calls `deploy-report.yml` with `e2e: true` (refused outside SOFTURE/AI as well): the CLI
from the tag writes the report into a fixture body, uploaded as `deploy-report-body` instead of edited into a
release; [`e2e/check-report.sh`](e2e/check-report.sh) checks the owner's line, a status row per job and one
`deployed` row with the built image.

The caller's `checks` job calls `deploy-release-checks.yml` with `runs-on: '["ubuntu-latest"]'` and trivial
commands: the array form of the runner input, on a real runner ("Runner" above).

The caller's `assert` job runs [`e2e/check-received.sh`](e2e/check-received.sh): the image is
`localhost:5000/softure/ai-deploy-e2e:<sha>`, the command line `deploy <sha>`, the files are byte for byte the tag's,
and `.env.prod` (0600) holds exactly the compose file's required names, not the extra secret the caller also passes.
The server files are `init`'s output for the example app, committed under [`e2e/app/`](e2e/app/); after a template
change, `npm run e2e-app -w @softure-ai/deploy` rewrites them (`tests/e2e-scripts.test.ts` fails until then). `check`
refuses `e2e` unless the caller is `SOFTURE/AI`, so an app can never take this path.

## `softure-deploy init`

Writes the files that describe one app's deploy, once. The app owns them afterwards: an existing file is kept and
named in the output, and only `--force` overwrites it.

```bash
softure-deploy init --domain=example.com --image=ghcr.io/acme/app [--dir=.] [--name=<slug>] [--paths=/] [--www] \
  [--acme-email=<email>] [--env=AUTH_SECRET,...] [--tables=users,billing.subscriptions] [--workflows-ref=<sha>] \
  [--cdn=cloudflare] [--report-role=<role>] [--edge=<network> | --tunnel] [--worker-dockerfile=<path>] \
  [--data-volume=<mount path>] [--worker-cpus=<n>] [--worker-memory=<size>] [--worker-tmpfs=<size>] [--public] \
  [--force]
```

| File | What it holds |
| --- | --- |
| `Dockerfile` | the `@softure-ai/ops` container recipe: a Next standalone build, a non-root user, `HEALTHCHECK` in the image and, with a database, `migrate.mjs`, the ops scripts and the exported migrations (bundled for plain Node, below) |
| `<--worker-dockerfile>` | with the job worker and `--worker-dockerfile=<path>`: the worker's own image (below), at that path |
| `.dockerignore` | local state and secrets out of the build context |
| `docker/prod/docker-compose.yml` | Traefik (not with `--edge` or `--tunnel`), `cloudflared` (with `--tunnel`) and the app; with a database also Postgres (port on `127.0.0.1` only) and the one-off `migrate` service the app waits for |
| `docker/prod/traefik.yml` | without `--edge` or `--tunnel`: the apex router (`Host` and, unless `--paths=/`, `/`, `/_next/`, the health route and the given prefixes), security headers, the optional `www` redirect |
| `docker/prod/initdb/01-roles.sql` | with a database: the migrator and app roles of the ops recipe |
| `docker/prod/hooks/lib.sh` | helpers for the app's own hooks (below), shipped with every release |
| `docker/server/deploy.sh` | the server's forced command for `deploy-app.yml` (below) |
| `docker/server/cloudflare-only.sh`, `.service`, `.path`, `docker/prod/hooks/cloudflare-ranges.sh` | with `--cdn=cloudflare`: the origin firewall and its range refresh (below) |
| `scripts/migrate.ts` | with a database: the migrate step the `Dockerfile` bundles |
| `scripts/worker.ts` | with a database and `@softure-ai/jobs`: the job worker the `Dockerfile` bundles into `worker.mjs` and the compose file's `worker` service runs (below) |
| `.github/workflows/deploy.yml` | the caller: `deploy-app.yml` (`deploy: false`) with the domain, the image and the health path, then the deploy action in a `production` job with each secret the compose file requires by name, then the `report` job that calls `deploy-report.yml` ([Release report](#release-report)), as [`examples/deploy.yml`](examples/deploy.yml); a kept caller without that job gets a warning |
| `.github/workflows/release.yml` | the caller of `deploy-cut-release.yml` (below): *Run workflow* cuts the next date tag in `UTC` and starts `deploy.yml` on it |
| `.github/workflows/release-notes.yml` | the caller of `deploy-release-notes.yml` (below): *Run workflow* with `tag` and `body` replaces that release's body above its softure-deploy sections (`keep-report`) |
| `.github/workflows/checks.yml` | the caller of `deploy-release-checks.yml` (below): `static` on every pull request, the unit tests on demand or with the `run-tests` label |
| `deploy.json` | `publicPaths` (below) and a `verify` starter that checks only public paths: `/api/health` when the app has one, `/` without an error page only with `--public` (or when the app has no health route), HSTS present, `x-powered-by` absent; with a database and `--tables`, `database.rowCountTables`; with `--cdn=cloudflare`, the range refresh hooks |

- **Asked:** `--domain` and `--image`; `--paths`, `--www`, `--acme-email`, `--env` (the app's own secrets, added to
  the app service in the required form so `env render` renders them), `--tables` (what `row-counts` compares on
  the server, written into `deploy.json`; with a `deploy.json` that `init` keeps, add `database.rowCountTables` to it
  by hand), `--name` (compose project, server folder `/srv/<name>`, database name; default from `package.json`) and
  `--workflows-ref` (the commit SHA every caller pins, see [Which ref callers pin](#deploy-workflow); without it they pin
  the commit of the CLI's own release tag `deploy@<version>`; `master` only when given by name, or from a build that is
  no release, each time with a warning that prints the command that gives the release commit) and `--cdn=cloudflare` (the origin lock
  below; `cloudflare` is the only value) and `--report-role` (with a database, the read-only Postgres role
  `deploy.sh`'s `report` creates and reads as, default `softure_report`; see below) and `--edge=<network>` (an app that
  joins another stack's Traefik, below; not with `--cdn` or `--acme-email`, which belong to that stack) and `--tunnel`
  (an app that a Cloudflare Tunnel publishes, below; not with `--edge`, `--cdn`, `--acme-email`, `--www` or a
  `--paths` other than `/`, which all configure a Traefik). With the job worker: `--worker-dockerfile=<path>` (its own
  image), `--worker-cpus=<n>`, `--worker-memory=<size>` and `--worker-tmpfs=<size>` (its limits); and for any app
  `--data-volume=<mount path>` (below). The worker flags without the worker part are refused. `--public`: the whole
  app answers without a login, so `publicPaths` is `["/"]` and verify checks `/` too; without it `init` never
  verifies `/` of an app that has a health route, since behind Cloudflare Access or an app login `/` answers with a
  redirect to the login.
- **Read from the app:** `@softure-ai/db` in `package.json` turns on the database part, `@softure-ai/ops` the
  `/api/health` route (else `/`), `publicPaths` from the modules' public endpoints (`@softure-ai/ops`
  `/api/health`; `@softure-ai/mcp-access` `/api/mcp`, `/api/oauth/token`, `/api/oauth/register` and the two
  `/.well-known/oauth-*` documents; `@softure-ai/mailing` `/unsubscribe` and `/api/mailing/unsubscribe`; add the
  app's own, such as webhooks, by hand), `@softure-ai/jobs` (with `@softure-ai/db`) the job worker, a `public/` folder its `COPY`; a `next.config.*` without `standalone` is a warning,
  and so is, with a database, one whose `serverExternalPackages` does not name `@softure-ai/db` (without it
  `next build` cannot resolve the driver the app does not install; see the `@softure-ai/db` README, §2).
  An existing `docker/prod/docker-compose.yml` (kept, or replaced with `--force`) gives `deploy.sh` the Postgres
  major of the `postgres` service's image (`postgres:17-alpine` → a tools image with `pg_dump` 17; otherwise 16).
  With a database, a tag init cannot read (such as `latest`) is a warning naming the default it used. `report` reads
  as `softure_report`, never the app's role (issue #1876); `--report-role=<role>` names another read-only role, also
  with `--force`, and a drift test that renders `planInitFiles` with the same answers (`reportRole`) gets the same
  `deploy.sh`. Nothing is read from `softure.config`.
- **Build info:** the `app` service gets `SOFTURE_RELEASE: ${TAG}` (the release tag `deploy.sh` sets), and the
  Dockerfile declares `ARG SOFTURE_BUILD_COMMIT` right before `npm run build`, which the deploy workflow fills with the
  tag's commit. With `withBuildInfo` in `next.config` and the build info route of `@softure-ai/ops`, the workflow's
  `build-info-path` then checks that production runs the tag ([`softure-deploy smoke`](#softure-deploy-smoke)).
- **Values are narrow:** the domain, image, name, paths, e-mail, env names, tables and report role are checked against patterns
  before anything is written, so no value can break out of YAML, bash or a Traefik rule.
- **Secrets:** the compose file's required variables are the list the workflow renders: `POSTGRES_PASSWORD`,
  `SOFTURE_MIGRATOR_PASSWORD`, `SOFTURE_APP_PASSWORD` with a database, plus `--env`. The caller's deploy step passes
  each by name (an `env:` line and its name in `secret-names`), never the whole secrets context; a name added to the
  compose file later gets a line in both. Set them in the repository or the `production` environment. Use URL-safe passwords
  (`openssl rand -hex 32`): they go into connection URLs as they are.
- **Least privilege:** every service drops all Linux capabilities (`cap_drop: [ALL]`) and cannot gain privileges
  through a setuid binary (`no-new-privileges`). Postgres adds back only what its entrypoint needs to own the data
  folder and switch to the `postgres` user (`CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID`, `SETUID`), Traefik only
  `NET_BIND_SERVICE`; Traefik, `cloudflared` and the one-off `migrate` run with a read-only root. The app and the worker
  keep a writable root: Next's standalone server writes its incremental cache under `.next`, and a worker image may
  run tools (ffmpeg, a browser) that write to their home and cache folders. A compose file generated before 0.7.14 is
  kept as it is: copy these lines from a fresh `init` output into it and deploy.

**Job worker** (`@softure-ai/jobs`). The `worker` service runs the same image as the app with `node worker.mjs` and the
app's environment (`APP_ORIGIN`, `DATABASE_URL` as the app role, `--env`), so it needs no secret of its own. The image's
`HEALTHCHECK` asks the app's port, so the service replaces it with a liveness check of its own:
`node -e "process.kill(1, 0)"`, which passes while PID 1 (`node worker.mjs`) runs. `docker compose up --wait` needs
that check: it fails on a service whose health check is turned off (`healthcheck: disable: true`, "has no healthcheck
configured"). The check assumes `node` is PID 1, so the service sets no `init: true`; it proves that the process runs,
not that its job loop makes progress. With `@softure-ai/jobs` 0.1.3 or later (the installed version, else the lowest
one the app's range allows) `init` checks the loop instead: `scripts/worker.ts` passes
`healthFile: "/tmp/softure-jobs-worker.alive"`, which the loop touches after each round that reached the database, and
the check is `node worker.mjs --health` (healthy while the file is no older than five poll intervals, at least 30 s).
`init` warns when the app's jobs version is older and keeps the PID 1 check, since an older `worker.mjs --health` would
start a second worker.
It starts after `migrate`, and a deploy stops it with SIGTERM: running jobs get the module's `shutdownGraceMs` (20 s by
default) and the rest are released for the next worker; `stop_grace_period: 30s` leaves that time before Docker kills
it. `scripts/worker.ts` imports `handlers` from `src/jobs/handlers`; point it at the app's own module. An app that ran
`init` before it depended on `@softure-ai/jobs` re-runs `init --force` or copies the three parts (the file, the
`worker.mjs` bundle and `COPY` lines of the `Dockerfile`, the `worker` service) from a fresh `init` into a scratch folder.

**Health checks.** The app's `HEALTHCHECK`, the worker's and Postgres's checks probe every 2 s while the container
starts (`start_interval` within a `start_period` of 30 s, 60 s for Postgres, whose first boot runs initdb) and every
30 s once it is healthy: each check of the app and the worker starts a Node process, and at 10 s the worker's took
about half of an idle worker's CPU. `docker compose up --wait` returns as soon as the first fast probe passes; a
service that never becomes healthy fails it after about two minutes. `start_interval` needs Docker Engine 25 or later;
an older engine ignores it, so the first probe comes 30 s after the start and every deploy waits that long.
An app that warms itself before it reports healthy (`runWarmUp` of `@softure-ai/ops`, README "Start gate") answers 503
"starting" until its pages are warm: raise the app's `HEALTHCHECK --start-period` in the `Dockerfile` above the
warm-up's `totalTimeoutMs` (60 s by default; `--start-period=90s`, say), or the failed probes after the start period
count as failures and `up --wait` can fail a release that was only warming up.

**Worker image, data volume and limits** (issue #948). Three opt-in parts for a worker that does heavy work; without
the flags nothing changes.

- **A worker image of its own** (`--worker-dockerfile=docker/worker.Dockerfile`): for tools the web image should not
  carry (ffmpeg, a headless browser, fonts; several hundred MB, and a Chromium build alpine cannot run). The `worker`
  service runs `<image>-worker:${TAG}`; the caller workflow passes `worker-dockerfile` to `deploy-app.yml`, which builds
  it from the same context, tag and build arguments next to the app image and pushes it with the release tag; `deploy.sh`
  pulls both before anything restarts and `maintain` cleans up the old tags of both. init writes a starter at that path
  (kept when it exists): a Debian (glibc) builder that bundles `scripts/worker.ts` into `worker.mjs` like the app image
  does (`@softure-ai/marketing-kit` stays external and loads from `node_modules`: its footage blocks carry native
  binaries and resolve hyperframes at run time), then a runtime stage `FROM ${WORKER_BASE_IMAGE}` with `node_modules`,
  `worker.mjs` and the user uid 1001. Set
  `WORKER_BASE_IMAGE` to the image with the worker's tools, e.g. one built from `@softure-ai/marketing-kit`'s
  `docker/footage-worker.Dockerfile` (Debian trixie, ffmpeg with libzimg, chrome-headless-shell, fonts) and pushed by
  digest; the default `node:22-trixie-slim` has none of them. The base needs Node 22 and glibc. `prebuilt-image` and
  the end-to-end path take no worker image (`deploy-app.yml` refuses the combination).
- **A data volume** (`--data-volume=/app/data`): one named volume `app-data` mounted at that path in `app` and `worker`,
  for files both read and write, e.g. `createLocalStorage({ root: "/app/data/files" })` of `@softure-ai/files` (uploads
  and public links in the app, render output in the worker). Both Dockerfiles create the folder owned by uid 1001
  before `USER`, so a new volume takes that owner on its first mount and the non-root processes can write it. It lives
  in Docker's volumes, so `up` keeps it. A path below a system folder or `/app` itself is refused. The volume's free
  space is checked by `verify` through the health route: `@softure-ai/files`' health check fails below
  `health.minFreeBytes`, so `/api/health` stops answering `"status":"ok"`, which init's `deploy.json` verifies. Folders
  of it go into the backup with `data.backupPaths` in `deploy.json` (below); `checkSharedHostCompose` checks it with
  `dataVolume` ([Edge network](#softure-deploy-init)).
- **Worker limits** (`--worker-cpus=1.5`, `--worker-memory=2g`, `--worker-tmpfs=512m`): compose's `cpus` and
  `mem_limit` on the `worker` service and its `/tmp` as a tmpfs of that size, each only when asked, so a long render
  cannot starve the app or a neighbour app on a shared host. A worker killed at the memory limit restarts
  (`restart: unless-stopped`) and its job is retried by `@softure-ai/jobs`. Large build folders belong on the data
  volume, not in the tmpfs, which counts against the memory limit.

**Data backup** (`deploy.json`, with the database part and `--data-volume`):

```json
{ "data": { "backupPaths": ["cache/paid"] } }
```

Right after each database backup (the deploy's `backup` step and `maintain`'s), `deploy.sh` archives the listed
folders of the data volume (relative to its mount path, plain segments, no `..`) with `tar` in a one-off `app`
container into `backups/data-<UTC yyyymmdd-hhmmss>.tar.gz` (mode `0600`, through a hidden file renamed only when tar
succeeds), and keeps the database's retention: the newest seven, none older than 30 days. Its step line is
`step|backup-data|ok|<file>`; a failure stops the release before anything restarts. A listed folder that does not
exist in the volume yet (the first release on a new volume) is skipped and named in the step line
(`<file> (skipped <paths>)`, or `skipped <paths>` with no archive when none exists). List only what cannot be rebuilt
(a cache of paid results); rendered files that can be made again stay out. Without `data.backupPaths` nothing is
archived.

**Bundled for plain Node.** `migrate.mjs` and `ops/<name>.mjs` are ESM bundles that `node` runs outside Next, from
code the app shares with its server build. Two esbuild flags make that work: `--alias:server-only=./.esbuild/empty.mjs`
(the `server-only` package throws outside React's server build, so it becomes an empty module) and a banner that
defines `require` through `createRequire`, so a CJS dependency inside the ESM bundle can `require` Node's modules:

```sh
--banner:js="import { createRequire as __bundleCreateRequire } from 'module'; const require = __bundleCreateRequire(import.meta.url);"
```

The banner imports `createRequire` under its own name because esbuild never renames what a banner declares: a bundled
package that imports `createRequire` at the top level (`@softure-ai/observability` from 0.4.0) would otherwise declare
it twice, and the bundle fails to load with `SyntaxError: Identifier 'createRequire' has already been declared`. An
app generated before 0.1.8 adds both flags to its esbuild commands, and the `mkdir -p .esbuild && printf …` line; an
app generated by 0.4.6 or earlier replaces the banner of each esbuild command with the one above.

**Cloudflare origin lock** (`--cdn=cloudflare`). Behind Cloudflare, anyone who finds the server's address can talk
to Traefik directly and send any `cf-connecting-ip`, so rate limits keyed on it (`@softure-ai/security`'s
`cloudflareIp`) count nothing. init adds:

- `docker/server/cloudflare-only.sh` and its units `cloudflare-only.service` and `cloudflare-only.path`, which root
  installs once (the steps are in the script's header: `/usr/local/sbin/<name>-cloudflare-only`, units in
  `/etc/systemd/system/`). The script never lives in the app folder, which the deploy user rewrites. It reads
  `/srv/<name>/cloudflare-ips.txt` (a line that is not a CIDR, a `/0`, or no IPv4 range changes nothing), fills a
  chain `SOFTURE-CLOUDFLARE` with a `RETURN` per range above a final `DROP` (the `DROP` goes in first, so a refill
  never opens the origin), and jumps to it from `DOCKER-USER` for TCP whose original destination port is 80 or 443
  on the external interface (the default route's; `CLOUDFLARE_ONLY_INTERFACE` overrides it). Published ports never
  pass `INPUT`, so `DOCKER-USER` is the chain that sees them. IPv6 uses ip6tables' `DOCKER-USER` when Docker manages
  ip6tables, else `INPUT` (where `docker-proxy` takes IPv6 connections). The `.service` runs whenever Docker starts,
  the `.path` whenever the ranges file changes.
- `docker/prod/hooks/cloudflare-ranges.sh`, run as the `post-up` hook `cloudflare-ranges` and the `maintain` hook
  `cloudflare-ranges-daily`: downloads `https://www.cloudflare.com/ips-v4` and `/ips-v6` and rewrites
  `cloudflare-ips.txt` (by a rename) only when they changed. A malformed list is refused; a failed download keeps
  the ranges already there with a warning and fails only when there are none yet (the first release needs
  Cloudflare reachable).
- `forwardedHeaders.trustedIPs` on both Traefik entry points, from the ranges this version ships, so
  `X-Forwarded-For` is kept from Cloudflare only. The hook warns when Cloudflare publishes a range missing there;
  copy the new list into the compose file. An app that keeps Traefik's static configuration in a file instead of
  flags (Traefik takes one source) names it in both hooks' `run`, relative to the compose file's folder:
  `["bash", "hooks/cloudflare-ranges.sh", "--traefik-static-config", "traefik/traefik.yml"]`. The hook then reads
  every `trustedIPs` list of that file (YAML block or flow lists, TOML arrays) and warns about each range one of
  them lacks; a file it cannot read, or one without `trustedIPs`, is a warning too (issue #560). `proxyProtocol` stays off: Cloudflare's HTTP proxy does not send it (only
  Spectrum does).
- A `next` line in init's output for the two steps init cannot do: root's install, and the `DEPLOY_ORIGIN_IP` secret
  that makes the deploy workflow's `verify --origin` check that a direct connection gets no answer.

**Edge network** (`--edge=<network>`, issue #516). For an app that runs as a second compose project on a server whose
Traefik belongs to another app's stack. A second Traefik would clash on ports 80 and 443, so init writes none:

- the compose file has no `traefik` service, no `letsencrypt` volume, and a top-level network `edge` that is the
  external `${EDGE_NETWORK:-<network>}`; the `app` service joins `edge` and `default` (Postgres and `migrate` stay on
  `default`);
- the network's name belongs to the server, not the app (issue #1429): both the network and the label
  `traefik.docker.network` read the optional variable `EDGE_NETWORK`, with `<network>` as the default. Set it as a
  repository or `production` environment variable (`softure-host app add` sets it from the inventory's
  `edge.network`) and `env render` writes it into `.env.prod`, so one generated file deploys to servers whose edge networks have other
  names; without it the app joins `<network>`, as before;
- the app is published by labels instead of `traefik.yml`, which init does not write: `traefik.enable`,
  `traefik.docker.network=${EDGE_NETWORK:-<network>}`, a router `<name>` with the same rule `traefik.yml` would hold, entry point
  `websecure`, certificate resolver `letsencrypt`, service port 3000 and the security headers as the middleware
  `<name>-security-headers`; with `--www` a router `<name>-www` and the redirect `<name>-www-to-apex`. The names carry
  the app's `<name>`, so they never meet the other stack's routers;
- the edge proof (issue #1329): the network's other containers reach `app:3000` without the router, so they could send
  any `CF-Connecting-IP` or `X-Forwarded-For` and pick their own rate-limit key. The router's first middleware
  `<name>-edge-proof` sets `X-Softure-Edge-Proof` to `${EDGE_PROOF_SECRET:?}` (overwriting a client's value), and the
  app gets the same `EDGE_PROOF_SECRET`. It is a required secret, so the generated `deploy.yml` passes it; init prints
  two `next` lines: set it in the `production` environment (`openssl rand -hex 32`), and wrap the app's resolver in
  `edgeProofIp` from `@softure-ai/security`
  (`clientIp: edgeProofIp({ resolver: cloudflareIp(), secret: process.env.EDGE_PROOF_SECRET })`), which trusts the
  inner resolver only on a request that carries the secret. The value sits in the container's labels: keep the edge
  Traefik's API and dashboard off the shared network;
- `deploy.sh`'s switch starts `app` (the migrate service runs through `depends_on`) and the worker when there is one;
  there is no `traefik` step.

The edge Traefik must run the Docker provider (`--providers.docker=true`, `--providers.docker.exposedByDefault=false`)
with the entry point `websecure` and the certificate resolver `letsencrypt`; with other names, edit the labels. The
network (the one `EDGE_NETWORK` names, else `<network>`) must exist before the first release (`docker network create
<network>`, joined by the edge Traefik). With a
database, init warns that Postgres is published on `127.0.0.1:5432`, which the first app's Postgres may hold: change
the host port in the compose file, or drop it and set `database.access` to `compose-exec` in `deploy.json`. The
Cloudflare origin lock is host-wide and stays with the stack that installed it.

**Cloudflare Tunnel** (`--tunnel`, issue #905). For an app behind Cloudflare whose origin must answer nothing that
does not come through the owner's own zone. A shared Traefik that admits Cloudflare's ranges admits every Cloudflare
customer: a request proxied by another account (its own zone or a Worker) with the right `Host` reaches the origin
around Cloudflare Access, and Authenticated Origin Pulls needs a Traefik TLS option that Docker labels cannot declare.
A tunnel touches no shared proxy:

- the compose file has no `traefik` service, no `letsencrypt` volume and no published port but Postgres's loopback one;
- `cloudflared` (`cloudflare/cloudflared:<release>@sha256:…`, pinned in `IMAGE_PINS`) runs
  `tunnel --no-autoupdate run` with `TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN:?}`, `read_only`, `cap_drop: [ALL]` and
  `no-new-privileges`, on the project's network `tunnel` only, so it reaches the app but not Postgres;
- the `app` service joins `tunnel` and `default`, carries `traefik.enable=false` (so a host Traefik that exposes
  containers by default leaves it alone) and `depends_on` `cloudflared`, so `deploy.sh`'s switch (`app` and the
  worker) starts the tunnel too; there is no `traefik` step;
- `CLOUDFLARE_TUNNEL_TOKEN` is a required secret like the passwords, so the generated `deploy.yml` passes it by name.

The steps init prints as `next` lines, once per app:

1. In Cloudflare Zero Trust (Networks → Tunnels), create a remotely managed tunnel ("Cloudflared" connector) and copy
   its token.
2. Give it the public hostname `<domain>` with the service `http://app:3000`. Path restrictions (`--paths`) and the
   `www` redirect (`--www`) are Traefik rules, so with a tunnel they live in Cloudflare: a path on the public hostname,
   a redirect rule from `www` to the apex. Put Cloudflare Access on the hostname as before.
3. Set the secret `CLOUDFLARE_TUNNEL_TOKEN` in the `production` environment.
4. Send the security headers the Traefik middleware used to add from the app. `deploy.json` checks HSTS; in
   `next.config.ts`:

```ts
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};
```

Once the tunnel serves the domain, remove the app's old router from the shared Traefik and its DNS record pointing at
the server; `verify --origin` (`DEPLOY_ORIGIN_IP`) keeps checking that a direct connection gets no answer. With a
database, init warns about Postgres's loopback port as with `--edge`.

**Guard the compose file** (issue #600). Names are global on a shared Traefik and the neighbour's stack owns the
network, so a test of the app's own keeps its production compose file in line; the release checks run it with the
rest of the app's tests. `checkSharedHostCompose` from `@softure-ai/deploy/testing` returns the violations as values,
each with its `rule`, `service` (`null` for a top-level one) and `message`; an empty list passes:

```ts
import { readFileSync } from "node:fs";
import { checkSharedHostCompose } from "@softure-ai/deploy/testing";

it("keeps the production compose file safe next to the edge stack", () => {
  const compose = readFileSync("docker/prod/docker-compose.yml", "utf8");
  expect(checkSharedHostCompose(compose, { edgeNetwork: "proxy", namePrefix: "acme", bypassPaths: ["/mcp", "/oauth"] })).toEqual([]);
});
```

| Rule | Breach |
| --- | --- |
| `edge-network-missing` | no top-level network joins `edgeNetwork` (by `name`, by key, or the legacy `external: { name }`) |
| `edge-network-not-external` | a network declares `edgeNetwork` instead of joining it with `external: true` |
| `edge-network-changed` | the external network sets anything besides `external` and `name` (`driver`, `ipam`, `internal`, ...) |
| `host-ports` | a service publishes `ports`, a loopback one included: the neighbour may hold it (drop Postgres's port and set `database.access` to `compose-exec`) |
| `host-network` | a service uses `network_mode: host` |
| `traefik-name-prefix` | a Traefik router, middleware or service (`http`, `tcp`, `udp`) is not named `namePrefix` or `<namePrefix>-...`; `acme` does not pass `acmecorp` |
| `traefik-network` | `traefik.docker.network` names another network than `edgeNetwork` |
| `bypass-path-blocked` | a router that serves a bypass path (or part of it) carries a `basicAuth`, `digestAuth`, `forwardAuth`, `ipAllowList` or `ipWhiteList` middleware, also inside a `chain` |
| `bypass-path-claimed` | a router that serves a bypass path has no `Host` matcher, so it takes the path on every host of the edge proxy |
| `edge-proof-missing` | a router whose service is not `@internal` runs no `headers` middleware (directly or in a `chain`) that sets the edge proof header (`edgeProofHeader`, `X-Softure-Edge-Proof` by default, `DEFAULT_EDGE_PROOF_HEADER`) as a non-empty `customrequestheaders` value; `edgeProofHeader: false` skips the rule |
| `compose-unreadable` | the file is not YAML or not a mapping |

Values go through compose's interpolation first (issue #1429): `${NAME:-default}` and `${NAME-default}` resolve to the
default, or to the value the `env` option sets (`env: { EDGE_NETWORK: "web" }`, with compose's rule that `:-` also
replaces an empty value), and a bare `${NAME}` resolves when `env` sets it. Required forms (`${NAME:?}`) and a bare name
`env` lacks stay as written; `$$` is a literal dollar. So the file `init --edge=proxy` writes passes with
`edgeNetwork: "proxy"` and no `env`, and a test that checks it for a server with another network passes
`edgeNetwork: "web", env: { EDGE_NETWORK: "web" }`.

With `ingress: "tunnel"` (an app that [Cloudflare Tunnel](#softure-deploy-init) publishes) the edge rules turn
around: `edge-network-missing`, `edge-network-not-external`, `edge-network-changed`, the Traefik name and network rules
the bypass rules and `edge-proof-missing` are not checked, `host-ports` and `host-network` still are, and two rules take their place:

| Rule | Breach |
| --- | --- |
| `edge-network-joined` | a top-level network names `edgeNetwork` (joined as external or declared) |
| `traefik-routing` | a service carries a `traefik.*` label other than `traefik.enable=false` |

`init --tunnel` writes a file that passes with `ingress: "tunnel"`, except for the Postgres port of an app with a
database. `ingress: "edge"` is the default.

With `dataVolume: { mountPath: "/app/data" }` (an app with [`--data-volume`](#softure-deploy-init), either ingress) the
shared volume is checked too; init's file passes:

| Rule | Breach |
| --- | --- |
| `data-volume-missing` | `app`, or `worker` when the file has one, mounts no named volume at `mountPath` (nothing, or an anonymous volume); or there is no `app` service |
| `data-volume-bind` | a host folder (`./data`, `/srv/...`, or a name no top-level volume declares) is mounted there instead of a named volume |
| `data-volume-split` | `app` and `worker` mount different volumes there |

Labels are read as a map or a `key=value` list, on the service and under `deploy.labels`. A router serves a bypass
path when one of its `Path`, `PathPrefix` or `PathRegexp` matchers reaches under it, or it has none, unless a negated
`!PathPrefix` covers the whole path; a router without a `rule` has the provider's `Host` default. Only middlewares
defined in the file are known: a reference to another provider's (`auth@file`) is not counted, and a `PathRegexp` that
JavaScript cannot compile matches nothing. `init --edge` writes a file that passes, except for the Postgres port of
an app with a database. Empty `edgeNetwork` or `namePrefix`, or a bypass path without a leading `/`, throws.

An app whose host sits behind an outer sign-in (Cloudflare Access on every path) passes `health-status` or
`health-headers` to the deploy action, so the health wait gets through. The routes in `deploy.json` are requested
without those headers and would see the sign-in: list only routes the proxy lets through, or set `verify: false` on the
action and verify from a job of the app's own.

Let's Encrypt keeps working through Cloudflare's proxy: Cloudflare forwards `/.well-known/acme-challenge/` over
HTTP even with "Always Use HTTPS".

**`deploy.sh` on the server.** Once, by hand: copy `docker/server/deploy.sh` to `/srv/<name>/` (a folder the SSH
user owns) and bind the deploy key to it in `authorized_keys` (`command="/srv/<name>/deploy.sh",restrict …`). Every
release then brings the rest. It answers four commands in `SSH_ORIGINAL_COMMAND`, six with a database (anything
else, or more than one line, exits 2; `maintain` also takes a hook's name, below; `cleanup` is in
[Server cleanup](#server-cleanup)):

- **`status`**, read only (no lock, nothing written): `status|tag|<tag in .deployed-tag>`, `status|env-tag|<TAG in
  .env.prod>`, `status|containers|<service:status …>` and `status|health|<the app container's health>`, each `none`
  when there is nothing yet. For the owner: `ssh -i <deploy key> <user>@<host> status`.
- **`deploy <tag>`** with the release archive on stdin:
  1. refuses anything but a Docker tag; reads at most 16 MiB, refuses an archive with anything but files and folders,
     a path outside it or a name the server keeps (`.env.prod.prev`, `.deployed-tag`, `.deploy.lock`, `backups`,
     `releases`), unpacks it into `releases/<tag>/` and checks the compose file with
     `docker compose config`. When the archive's `deploy.sh` differs from the running one, the shipped script runs
     the release (issue #621): the running copy hands it the same command and archive from a copy in the run's
     temporary folder, keeps the lock for it and ends with its status, so a release whose script starts a new service
     (the jobs `worker`) starts it in that release. Only a script that takes the hand-off gets it: one from 0.4.3 or
     earlier (a rollback to an old tag) is run by the running copy as before;
  2. saves every installed file the release is about to replace, then moves `.env.prod` into place (0600) with
     `TAG=<tag>` in it (so a `docker compose` by hand or from the cron runs the live release), copies the other files
     next to itself (in place, so Traefik's bind-mounted rules keep their inode; files 0644, folders 0755), replaces
     itself by a rename, reads the release's `deploy.json` through
     `softure-deploy server-settings` (the `settings` step; an invalid file stops the release before anything
     restarts), removes the release folders beyond the newest `releases.keep` (default 5; the previous tag's always
     stays) and pulls the image. A `.registry-token` in the
     archive (non-empty, or the release is refused) is never installed: the pull logs in with it under a
     `DOCKER_CONFIG` in the run's temporary folder, removed with it, so the host's own Docker login is neither used
     nor changed;
  3. with a database: starts Postgres, runs `backup` (`--keep=7 --max-age-days=30`), copies the migrations out of the
     new image for `schema-guard`, and saves `row-counts` (all through `npx @softure-ai/deploy@<this version>` on the
     host, or through the helper image on a host without Node, below; against `127.0.0.1`) for `database.rowCountTables` of the `deploy.json` this release shipped
     (`releases/<tag>/deploy.json`); without that file or key, and on the first release, the counts are skipped. The
     count before the switch runs against the old schema, so a table the release's own migration creates is
     counted as absent and may join the list in that release. With `database.appMigrations` it also copies the app's
     journal out of the new image and the schema step checks it against the app ledger (an image without that file
     stops the release); `database.excludeTableData` and the tables the database marks as derived
     ([`derived-tables`](#softure-deploy-derived-tables)) go to the backup;
  4. runs the `pre-migrate` hooks (below), then keeps the replaced `.env.prod` as `.env.prod.prev` (0600) and switches: `docker compose up -d --wait` (the
     migrate service runs before the app); recreates Traefik when its rules changed (a running Traefik holds the
     rules it started with);
  5. with a database: `row-counts --compare`;
  6. records the tag in `.deployed-tag`, writes its crontab lines (below) and runs the `post-up` hooks.
- **`maintain`**, the daily cron's command: with a database a `backup` with the same retention, so no dump outlives
  30 days between releases either, and its test restore (`verify-backup`, below); then the steps of
  [`cleanup --commit`](#server-cleanup) with `releases.keep` (the release folders and this app's image tags beyond
  it, the old tools images, dangling images and build cache older than 24 hours); then the `maintain` hooks without a
  schedule. **`maintain <hook>`** runs only that scheduled hook (its own crontab line); a name
  `deploy.json` does not schedule fails.
- **`verify-backup`**, a step of `maintain` with a database (issue #561): on the Sunday run by default, maintain counts
  `database.rowCountTables` less `database.excludeTableData` (their rows are not in the dump, so they would restore
  empty) right before the backup, and the tables the restored copy marks as derived are not compared either, restores the new dump with `pg_restore --exit-on-error` into the throwaway database
  `softure_verify_backup` of the same Postgres (in the `postgres` service, as `POSTGRES_USER`, else `postgres`, in
  both access modes, so the dump meets the server's roles and extensions), compares the restored counts with
  `row-counts --compare` (none may be lower) and drops the database again, also after a failure. A dump that does
  not restore (cut short, corrupted, a role or extension the server lacks) or holds fewer rows fails the run:
  `result|failed|verify-backup|<message>`; on success `step|verify-backup|ok|<dump file>`, on other days
  `step|verify-backup|ok|skipped`. `database.verifyBackup` in `deploy.json` sets how often: `"weekly"` (default),
  `"daily"` or `"never"`. The restore needs free disk for a second copy of the database while it runs.
- **`offsite-backup`**, a step of `maintain` with a database (issue #1210), right after `backup` (and `backup-data`):
  when `.env.prod` sets `BACKUP_S3_BUCKET`, the new dump and data archive are encrypted with age to
  `BACKUP_AGE_RECIPIENT` (a public key) and uploaded to an S3-compatible store with a write-only token, by
  [`@softure-ai/backup`](../../modules/backup/README.md)'s CLI (`npx`, or `softure-backup` in the helper image, which
  installs it next to this CLI). The settings (`BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`,
  `BACKUP_S3_PREFIX`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT`) reach the CLI
  only in its environment, never as arguments; `init` lists them, all optional, in the compose file's
  `x-offsite-backup` block so `env render` writes them into `.env.prod`. Each run is recorded in the app's
  `backup.runs` table through `psql` as `POSTGRES_USER`; an app without that table (no `@softure-ai/backup` module
  migrated) gets `; status not recorded …` on the step line and nothing fails. Without `BACKUP_S3_BUCKET` the step is
  `step|offsite-backup|ok|not configured` and starts nothing. A failed upload does not stop the steps after it: they
  run, and `maintain` then ends `result|failed|offsite-backup|<message>` with the CLI's safe message. Nothing remote is
  ever deleted: the bucket's lifecycle rule keeps the copies.
- **`run <script> [--key[=value] …]`** and **`report [--key=value …]`**, with a database: an ops script of the live
  image, or a read-only SQL file on stdin; see [Ops scripts and reports on the server](#ops-scripts-and-reports-on-the-server).

**Database access.** By default (`database.access: "host"`) the database steps connect to the Postgres the compose
file publishes on `127.0.0.1:5432` as `postgres` with `POSTGRES_PASSWORD`. With `"compose-exec"`, `pg_dump` and `psql`
run inside the `postgres` service (`docker compose exec -T postgres`, as `POSTGRES_USER` on `POSTGRES_DB` of
`.env.prod`, defaulting like the Postgres image) and the CLI reads their output with `--stdin`: for a Postgres that
publishes no port, and no `POSTGRES_PASSWORD` is needed. The dump lands in a hidden file in the backup folder first,
so a failed `pg_dump` leaves no dump behind.

**Hooks.** `deploy.json`'s `hooks` add the app's own steps at three points, in their order:

```json
{
  "database": { "access": "compose-exec", "appMigrations": { "journal": "/app/drizzle/meta/_journal.json" } },
  "hooks": {
    "pre-migrate": [{ "name": "migrate", "compose": ["run", "--rm", "migrate"] }],
    "post-up": [{ "name": "publish-content", "compose": ["exec", "-T", "app", "node", "publish.mjs"] }],
    "maintain": [
      { "name": "send-mail", "schedule": "0 9,21 * * *", "compose": ["exec", "-T", "app", "node", "send.mjs"] },
      { "name": "purge", "run": ["bash", "scripts/purge.sh"] }
    ]
  }
}
```

- A hook is `compose` (arguments of `docker compose` with this release's compose file and `.env.prod`) or `run` (a
  command run in the app folder; a script the release ships is installed `0644`, so run it through `bash`). Each gets
  `TAG`, `IMAGE` and `PREVIOUS_TAG`, prints `step|<name>|ok` when it succeeds, and its own output goes to stderr.
- `pre-migrate` runs before the switch: a failure puts the previous files back like any step before it. `post-up`
  runs once the release is live: a failure fails the release and rolls nothing back. `maintain` runs in the daily
  `maintain`, or, with a five-field cron `schedule`, on a crontab line of its own (`maintain <name>`, logged under
  `<name>-<hook>`).
- Names are lower case and unique across the points, and not a step name `deploy.sh` uses itself (`backup`,
  `switch`, …).
- Without a database the CLI is needed only for a `deploy.json` that has `hooks`.
- `docker/prod/hooks/lib.sh` holds what every hook script re-defines. A hook script starts with
  `set -euo pipefail` and `. hooks/lib.sh`, then has `fail <message>` (`hook: <message>` on stderr, exit 1),
  `compose <args>` (`docker compose` with this release's compose file and `.env.prod`), `env_value NAME` (the value in
  `.env.prod`, without `env render`'s single quotes; fails when it is not there) and `require_min_length NAME N`
  (fails, naming the variable only, when its value is shorter).

**Restore.** A step that fails before the switch puts the saved files and `.env.prod` back (the rules by copying onto
the installed file, the script by a rename) and removes files and folders the release added; containers it already
started stay (a changed `postgres` service starts at step 3). From the switch on nothing is put back: the migrations
may have run, and old files over a new schema are worse than a stopped release. A rollback is a redeploy of the
previous tag, which the failure message names.

**Output.** One line per finished step on stdout, `step|<name>|ok[|<detail>]` (`archive`, `files`, `pull`,
`settings`, `postgres`, `backup`, `schema`, `row-counts-before`, `switch`, `traefik`, `row-counts-after`, `tag`, `cron`
and each hook's name, then the cleanup's `images`, `tools-images`, `dangling`, `build-cache`, `images-prune` and
`disk-after`; `restore` after a restore; `backup`, `backup-data`, `offsite-backup`, `verify-backup`, `releases`, `images`,
`tools-images`, `dangling`, `build-cache`, `images-prune` and the hooks for `maintain`; [`cleanup`'s](#server-cleanup) own), and every `deploy`,
`maintain` or `cleanup` run, refused commands included,
ends with `result|ok` or `result|failed|<step>|<message>`; `<step>` is `tools-image` when the helper image of a host
without Node cannot be built (that step prints no `ok` line). Messages for people start with `deploy:`.

**Cron.** Each release rewrites the deploy user's crontab lines marked `# softure-deploy:<name>`: `maintain`
daily at 03:17 server time, its output to syslog under `<name>-maintain` (`journalctl -t <name>-maintain`), and one
line per scheduled `maintain` hook. Other
lines, other apps' marked lines included, stay. `deploy`, `maintain` and `cleanup` never run at the same time: all take
`.deploy.lock` with `flock` and wait up to 10 minutes for it.

Shipping `deploy.sh` widens nothing: whoever holds the deploy key already picks the image and its environment, and
the deploy user runs Docker, which is root on the host.

The host needs Docker with the compose plugin (a registry login only with `registry-token: false`), `cron` and
`flock` (both in Ubuntu's base system), and with a database Node.js 22 and `pg_dump` of the compose file's Postgres
major version, or neither: on a host without `node` and `npx`, `deploy.sh` builds a helper image once per CLI version
(`softure-deploy-tools-<name>:<version>-pg<major>`, a repository of the app's own, from the official `postgres:<major>-alpine` image, which carries that
major's `pg_dump`, `pg_restore` and `psql`, with Node copied from `node:22-alpine` and the CLI) and runs the database
steps in it with `--network host`, the deploy user's uid and the app folder mounted at the same path. The build needs
the registry once and no Alpine package, so it works for every major Docker publishes whatever Alpine release the
images float to (#1673). `deploy`, `maintain` and `cleanup` build a missing image first, in a step of its own: a failed
build ends the run with `result|failed|tools-image|cannot build the helper image <tag> …` before anything restarts,
and the tail of the build's output goes to stderr. Each call in the image builds it again when it is missing, and when
`docker run` cannot start it (exit 125) the call builds it if needed and runs once more (#1852); a call fed through
stdin (a restore) is not repeated. CI generates the files for the example app, staged as a
standalone app, and builds its image from the generated `Dockerfile` (`npm run e2e:deploy-init`).

### Pinned base images

Every image the generated files build from or run is pinned to an exact version and the digest of its multi-platform
index, never a floating tag, so a release builds and runs the images it was tested with: the `Dockerfile`'s
`ARG NODE_IMAGE` (`node:22.x.y-alpine@sha256:…`), the worker Dockerfile's builder and `WORKER_BASE_IMAGE` default
(`node:22.x.y-trixie-slim@sha256:…`), the compose file's `postgres` (`postgres:<major>.<minor>@sha256:…`, Debian as
before), `deploy.sh`'s helper image (`postgres:<major>.<minor>-alpine@sha256:…` with Node from the pinned
`node:22` alpine), the compose file's own Traefik (`traefik:v3.5.x@sha256:…`, the service that reads the Docker socket
and terminates TLS) and the tunnel's `cloudflared` (`cloudflare/cloudflared:<release>@sha256:…`, the newest release).
The pins live in one generated module, `IMAGE_PINS` (exported), for Postgres 13 to 18; a compose file on another major
keeps its floating tag.

The package refreshes them before each release: `npm run image-pins -w @softure-ai/deploy` resolves each floating tag
on Docker Hub to its exact tag and digest and rewrites `src/init/image-pins.ts` (`-- --check` only reports stale
pins); the diff is reviewed with the release. The files init wrote are the app's, so a new version's pins reach an
app when it regenerates a file (`softure-deploy init --force`, or takes the lines from the new version's output). To
keep its own copies fresh in between, an app adds Dependabot's `docker-compose` entry, which updates a pinned
`image:` line's version and digest:

```yaml
# .github/dependabot.yml
  - package-ecosystem: docker-compose
    directory: /docker/prod
    schedule:
      interval: weekly
```

`NODE_IMAGE` stays a build argument: a build that has to avoid Docker Hub's pull limit passes a mirror of the same
image (`NODE_IMAGE=mirror.gcr.io/library/node:22.x.y-alpine@sha256:…`).

### On Cloudflare Workers (`--host=cloudflare`)

`init --host=cloudflare --domain=<host>` writes a Worker instead of a server ([docs/07](../../docs/07-runtime-providers.md)):

| File | What it holds |
| --- | --- |
| `wrangler.jsonc` | `nodejs_compat`, the custom domain, OpenNext's assets, Smart Placement (or `--placement-region=aws:eu-central-1`), the Hyperdrive binding `HYPERDRIVE` (`--hyperdrive-id`, a placeholder until set) with a database, the Cron Trigger `* * * * *` with jobs, `APP_ORIGIN`, and `secrets.required` from `--env` |
| `open-next.config.ts` | the OpenNext build (`npx opennextjs-cloudflare build`) |
| `worker.ts` | with a database: OpenNext's `fetch` inside `withRequestDatabase` on the Hyperdrive URL (the scope's `waitUntil` passed on, so `after()` work keeps the database open), `registerCloudflareSockets(connect)` for `pg`, `scheduled` from `createScheduledHandler` with jobs, and the fetch wrapped with `withObservability` from `@softure-ai/observability/workers` with observability |
| `cloudflare-sockets.d.ts` | with a database: the types of workerd's `cloudflare:sockets`, which `worker.ts` imports |
| `scripts/migrate.ts` | with a database: the migration, run on the runner against the direct URL |
| `.github/workflows/deploy.yml` | a published release (or "Run workflow" with a tag) checks out the tag, runs `npm ci` and the `deploy-cloudflare` action from the `production` environment on `ubuntu-latest`, then `deploy-report.yml` |
| `deploy.json` | the verify routes, as on a VPS |

Every VPS flag (`--image`, `--edge`, `--tunnel`, `--cdn`, `--acme-email`, `--www`, `--paths`, `--tables`,
`--report-role`, `--worker-*`, `--data-volume`) is refused with `--host=cloudflare`; `--hyperdrive-id` and
`--placement-region` are refused without it. `init` prints the steps it cannot do: the devDependencies
(`@opennextjs/cloudflare`, `wrangler`), `platform: { host: "cloudflare" }`, the `CLOUDFLARE_API_TOKEN` secret and
`CLOUDFLARE_ACCOUNT_ID` variable of the environment, the Hyperdrive configuration, `MIGRATE_DATABASE_URL` and each
`--env` secret.

The action [`.github/actions/deploy-cloudflare`](../../.github/actions/deploy-cloudflare/action.yml) runs, in order:

1. checks the inputs, each secret name (present in the step's `env:`, not reserved) and the tag: the checkout is the
   tag's commit and that commit is on the release branch;
2. builds (`build-command`, default `npx --no-install opennextjs-cloudflare build`) and migrates with `DATABASE_URL` set
   to `migrate-database-url` (`migrate-command`, default `npx --no-install tsx scripts/migrate.ts`; skipped without a
   URL); `wrangler` defaults to `npx --no-install wrangler`. With `--no-install` a tool the app does not install fails
   the deploy instead of npx fetching its newest release into the production job, so the app keeps
   `@opennextjs/cloudflare`, `wrangler` and (with a database) `tsx` in its devDependencies;
3. `wrangler deploy --secrets-file`: the listed secrets, written to a mode-600 file under `RUNNER_TEMP` and removed in
   every case, go up with the code as one version, so no deployment runs old code with new secrets;
4. `softure-deploy verify <app-url> --config=deploy.json`;
5. after a red verify, `wrangler rollback`: the previous version, code and secrets, serves again and the job stays red
   (the database is not rolled back: migrations move forward only);
6. the `deploy-report` artifact in the VPS shape (`image` is `worker@<version id>`, server lines `step|migrate|ok`,
   `step|deploy|ok|<version>`, `step|rollback|ok`, `result|…`), so the release report works unchanged.

Moving an app between hosts is `init --host=… --force` plus `platform.host` in `softure.config`; the database moves
with `pg_dump`/`pg_restore` (the backup package's restore), and every package keeps its behaviour on both.

## Integration run

The remote integration run of the SOFTURE skills: `wt-integration.sh` (`softure-worktree`, `softure-worktree-manager`)
calls the commands `integration.remote` and `integration.lookup` of `context/workflow.json`, and these two meet that
contract with git alone, the same on a laptop and in a cloud session (no Docker, no GitHub API, no token beyond the
one `git push` already uses):

```json
"integration": {
  "remote": "npx softure-deploy integration run",
  "lookup": "npx softure-deploy integration lookup"
}
```

- **`softure-deploy integration run [--name=<n>] [--sha=HEAD] [--wait-minutes=30] [--remote=origin] [--main=<branch>]
  [--poll-seconds=15] [--ref-prefix=integration/] [--notes-ref=refs/notes/integration]`** pushes the commit to `integration/<name>` (`INTEGRATION_NAME`, `INTEGRATION_SHA` and
  `INTEGRATION_WAIT_MINUTES` stand in for the flags, as `wt-integration.sh` sets them), then fetches
  `refs/notes/integration` until the commit carries a new note, and prints it. It never replaces a ref: when
  `integration/<name>` already points at another commit, that is someone else's run and it exits 1; when it points at
  the same commit, it waits for that run without pushing. A run whose workflow never started leaves its ref behind;
  `git push origin --delete integration/<name>` clears it. The push goes through the app's own `pre-push` hook, which may run the
  whole unit suite: a push gets 60 minutes before it is given up (`git push gave no answer within 60 min`), while the
  reads of the remote (`ls-remote`, fetches) keep 2 minutes, so an unreachable remote still fails fast.
- **`softure-deploy integration lookup [--sha=HEAD] [--remote=origin] [--main=<branch>]
  [--notes-ref=refs/notes/integration]`** prints the stored result of
  the commit (fetched first, the local notes when the remote cannot be reached), so `wt-integration.sh` reuses a green
  result for the same commit instead of a new run.
- **`softure-deploy integration record --sha=<sha> --ref=<ref> --result=green|red [--results=<file>
  [--format=junit|playwright-json]] [--fail-on-flaky] [--run=<url>]`** is the workflow's side: it writes the note and
  pushes it, fetching and writing again when another run pushed its note first. The report is JUnit XML, or
  Playwright's JSON reporter output (`--format=playwright-json`, the default for a `.json` file); `--junit=<file>` is
  the older spelling of a JUnit `--results`. With `--fail-on-flaky` a report that names a flaky test is stored red and
  the command exits 1.

Both print the lines the contract names, on stdout (progress goes to stderr):

```text
integration: red
counts: 118/120
run: https://github.com/acme/app/actions/runs/7/attempts/1
red: checkout › refunds a failed payment
red: export › writes the PDF
new-red: export › writes the PDF
flaky: [chromium] › checkout.spec.ts › pays by transfer
```

`counts`, the `red` names and the `flaky` names (tests that passed only on a retry) come from the suite's report when
the workflow gets one; the result itself is the test command's exit code. `new-red` lists the red tests the latest result on the main branch does not have red (the
newest first-parent commit of `<remote>/<main>` with a note; `--main`, else `mainBranch` of `context/workflow.json`,
else `main`). Without a main-branch result no `new-red` line is printed, which the contract reads as "every red is
new". Playwright's JSON report marks flaky tests; JUnit does only in Surefire's `<flakyFailure>` and `<flakyError>`,
so a JUnit report from another writer prints no `flaky` lines.

| Exit | `run` | `lookup` |
| --- | --- | --- |
| `0` | green | a green result is stored |
| `1` | red, the run could not start (remote unreachable, push refused, name in use), or the remote could not be reached for the result while waiting (the run may still finish) | a red result is stored, or the remote could not be reached and nothing is stored locally |
| `3` | | no result for the commit |
| `75` | no result within `--wait-minutes` (retry later; the run may still finish) | |

The note is one line of JSON on the tested commit under `refs/notes/integration`: `result`, `sha`, `name`, the `ref`
that started the run, `passed` and `total` (null without a report), `red`, `flaky` (left out when empty, so the 0.1.7
CLI still reads the note), `run` (the Actions URL) and `finishedAt`. A newer run on the same commit replaces it. `git notes --ref=integration show <sha>` prints it after
`git fetch origin refs/notes/integration:refs/notes/integration`.

**An app with its own names.** An app that already keeps its results under another notes ref or branch prefix passes
`--notes-ref=refs/notes/<name>` and `--ref-prefix=<prefix>/` in both commands of `context/workflow.json`, and the same
`notes-ref` and `ref-prefix` to the workflow, so the main-branch baseline it has stays the one `new-red` compares with.
Notes in another format than the one above are not results: until a run of this package lands on the main branch,
`new-red` is not printed.

### Integration workflow

[`deploy-integration.yml`](../../.github/workflows/deploy-integration.yml) is the CI side. The app copies
[`examples/integration.yml`](examples/integration.yml), which runs it on a push of `integration/**` and of the main
branch (the baseline for `new-red`), and sets its suite:

1. the `test` job checks out the pushed commit without credentials (`contents: read`; `packages: read` for the image
   pull below, which the caller must grant too, or GitHub refuses the run at start), runs `setup-command`
   (default `npm ci`) and `test-command` with bash, and keeps the exit code as the result; the JUnit report at
   report (`results-report`, or `junit-report`), if set, is uploaded. A red suite fails the job, so the run shows red
   in Actions too;
2. the `record` job (`contents: write`, none of the app's code) runs `softure-deploy integration record` from npm
   with the tested commit, its ref, the result and the run's URL, then deletes `<ref-prefix><name>`; the main branch
   stays. A suite job that died before the suite ran (checkout, setup) records red; a cancelled one records nothing,
   so `run` ends with exit 75.

Inputs: `test-command` (required), `setup-command`, `results-report` and `results-format` (`junit` or
`playwright-json`, by the extension when empty; `junit-report` is the older JUnit form), `notes-ref` and `ref-prefix`
(above), `node-version`, `deploy-cli-version` (this package's version; the `integration` commands need the release
after 0.1.4, the inputs of issue #308 the release after 0.1.7). The suite job has a two-hour limit. A
suite that needs a Docker image or services builds and starts them in its own commands: the runner has Docker.

**Debugging files, a lighter checkout, a download cache (issue #368).** `artifact-paths` lists paths or globs inside
the repository, one per line (`!` excludes), e.g. `test-results/**` for Playwright's traces and screenshots; when the
suite is red or the job fails they are uploaded as the `integration-failure` artifact, kept 7 days, next to the report.
`sparse-checkout` takes gitignore-style patterns (cone mode off) for both jobs' checkouts, e.g. `/*` and
`!/docs/screenshots/` to leave a large folder the suite never reads out; empty checks out the whole tree.
`node-cache` (default `npm`, also `yarn`) caches the package manager's downloads through `setup-node`, keyed by the
lockfile; a repository without that lockfile sets it to `""`.

**A prebuilt image (release workflow).** A release that tests the image it is about to deploy calls the workflow with
`image: <registry/name>@sha256:<digest>` (the same value `deploy-app.yml` takes as `prebuilt-image`) on its tag push,
which the workflow then accepts. The test job pulls the image before the set-up, logging in with the optional
`registry-token` secret (e.g. `secrets.GITHUB_TOKEN` of a caller with `packages: read`) through a Docker config it
deletes in the same step. The set-up and suite commands see `INTEGRATION_IMAGE`, `INTEGRATION_EXPECTED_ORIGINS` (the
`expected-origins` input: the origins the image was built for, which the app's compose maps onto the runner) and
`INTEGRATION_FAIL_ON_FLAKY` (`true` with `fail-on-flaky`, e.g. for Playwright's `--fail-on-flaky-tests`). With
`fail-on-flaky` the record job also stores red and fails when the report names a flaky test, so a release that
`needs:` the run stops.

## Server cleanup

A host keeps every release's folder and image until something removes them, and a worker image with ffmpeg and
Chromium weighs gigabytes. Image tags are bounded by a fixed rule (issue #2022): once a release is live and healthy, this
app's tags other than the live one and the previous one (the rollback target) go, so a rollback to the previous release
needs no pull and a rollback to an older one pulls it, as every deploy does. A release that fails removes nothing.
`releases.keep` in `deploy.json` (issue #1171) bounds the release folders, which are small: the newest `keep` stay
(default 5, from 2 to 50). An app keeps 2, the live release and one rollback, with:

```json
{ "releases": { "keep": 2 } }
```

`init` writes `"releases": { "keep": 5 }`; an older app adds the key itself (a `deploy.json` without it keeps 5). An
app without a database and without hooks now reads its `deploy.json` through the CLI too (the host's `npx`, or the
helper image on a host without Node). A release applies it to the release folders once its settings are read, and,
once it is live (after the health check of the switch and the `post-up` hooks), frees the images: the steps `images` to
`images-prune` below with `--commit`, then `disk-after`, so a release frees the space its pull took and the host holds
two tags per image of each app after every release, not only after the next night. A failure there fails the release
with the tag recorded and rolls nothing back, like a failing `post-up` hook. The daily `maintain` runs everything
below, the safety net of a release cut short before its cleanup; an operator frees the disk on demand, and lists first
what would go, through the same forced command:

```bash
softure-deploy cleanup --host=app-prod                   # dry run: what would go, and about how many bytes
softure-deploy cleanup --host=app-prod --keep=2 --commit # removes it
ssh -i <deploy key> <user>@<host> cleanup --keep=2       # the same, without the CLI
```

`cleanup [--keep=<n>] [--commit]` takes the deploy lock and runs these steps, each a `step|<name>|ok|<detail>` line
(`removed …` with `--commit`, `would remove …` without), then `result|ok`:

- `plan`: `dry run, keep <n>` or `commit, keep <n>` (`--keep`, else `releases.keep` of the installed `deploy.json`);
- `disk-before` and `disk-after`: `df` of Docker's root folder (`<folder> <use>% used, <KiB> KiB free`) and
  `docker system df` per type (size and reclaimable);
- `releases`: the release folders beyond the newest `<n>`;
- `images`: this app's image tags (and its worker image's) other than the live and the previous one, with the bytes
  they free; `--keep` and `releases.keep` do not keep more tags;
- `tools-images`: this app's `softure-deploy-tools-<name>` tags other than the one this script uses; another app's
  helper images, and the `softure-deploy-tools:*` tags every app shared before 0.7.18, are never listed (#1852);
- `dangling`: dangling images older than 24 hours;
- `build-cache`: this app's helper image builds, then the host's build cache unused for 24 hours. The helper image is
  the only thing `deploy.sh` builds on the host (the app's image is pulled); its `RUN` line ends with
  `# softure-deploy-tools-<name>`, and `docker builder prune --filter 'description~=softure-deploy-tools-<name>$'`
  removes only that app's records no image uses any more. The records of the base images and of the `COPY` lines are
  the same for every app on the host and cannot be told apart, so only the 24-hour prune takes them. A daemon that
  refuses the filter leaves the step's first half undone and says so, without failing the run;
- `images-prune`: the tags kept and the space the steps before reclaimed: `kept <tag> and <previous>, reclaimed about
  <bytes> bytes (<size>)` (a dry run counts only the tags).

The live tag, the previous tag (the `TAG` of `.env.prod.prev`, or after a redeploy of the live tag the newest other
release folder) and every image a container uses, running or stopped, always stay. Only this app's repositories are listed: another compose project's
images, containers and volumes on the same host are never touched; dangling images and the build cache are the host's
own. Sizes are summed once per image id and leave out an id a kept tag shares; layers shared between images make them
an upper bound. Each removal is named on a `deploy:` line. Host settings outside Docker, such as a journald size limit
(`SystemMaxUse=` in `journald.conf`), belong to the server's own setup; on a small disk, set one.

## Ops scripts and reports on the server

An `@softure-ai/ops/scripts` script ([the ops README, "Safe ops scripts"](../../modules/ops/README.md#safe-ops-scripts))
or a SQL report runs against production from the operator's machine, through the same forced command as a release
(issue #247). The app keeps only the script definitions and the `.sql` files; no shell per script.

```bash
softure-deploy run --host=app-prod grant-access --email=a@example.com              # dry run
softure-deploy run --host=app-prod grant-access --email=a@example.com --commit     # writes
softure-deploy run --host=app-prod set-password --email=a@example.com --password-file=new-password.txt --commit
softure-deploy run --host=app-prod grant-access --help
softure-deploy report --host=app-prod reports/signups.sql --since=2026-10-01
```

**Setup, once per app** (an app `init` generated with this version has the first two):

1. One runner file per script in `scripts/ops/<name>.ts`, named like the script; definitions and their guard tests
   live elsewhere (a `*.test.ts` there is skipped):

   ```ts
   // scripts/ops/grant-access.ts
   import { runOpsScript } from "@softure-ai/ops/scripts";
   import config from "../../softure.config";
   import { grantAccess } from "../../src/ops/grant-access";

   process.exitCode = await runOpsScript({ script: grantAccess, argv: process.argv.slice(2), config });
   ```

2. The `Dockerfile` bundles them into `/app/ops/<name>.mjs` in the build stage, like `migrate.mjs`. An app generated
   before adds, after its migrate bundle, and next to its other `COPY --from=builder` lines:

   ```dockerfile
   RUN mkdir -p ops \
    && entries="$(find scripts/ops -maxdepth 1 -name '*.ts' ! -name '*.test.ts' 2> /dev/null || true)" \
    && if [ -n "$entries" ]; then \
         npx --yes --ignore-scripts esbuild@0.28.2 $entries --bundle --platform=node --format=esm --target=node22 \
           --external:pg --external:@electric-sql/pglite \
           --external:drizzle-orm/pglite --external:drizzle-orm/node-postgres --outdir=ops --out-extension:.js=.mjs; \
       fi
   COPY --from=builder /app/ops ./ops
   ```

3. `deploy.sh` of this version (a release ships it), and the operator's own key bound to it in `authorized_keys`, like
   the deploy key: `command="/srv/<name>/deploy.sh",restrict ssh-ed25519 AAAA… <name>-operator-<label>`. On a server
   set up with `@softure-ai/host`, `softure-host operator add-key` writes that line (see the host README,
   [Running operator commands](../host/README.md#running-operator-commands)); do not edit the file by hand. `--host` is
   an ssh host or a `~/.ssh/config` alias naming the user and that key (`--port` and `--ssh=<program>` when needed).

**`run`.** Client flags (`--host`, `--port`, `--ssh`) come before the script; every word after it is the script's,
`--help` included. The server checks the name (kebab-case) and each word (`--key` or `--key=value`), takes the deploy
lock (no script during a release), and runs `docker compose exec -T app node ops/<name>.mjs <words>` in the live app
container, so the script has the app's `DATABASE_URL` (`softure_app` in init's compose file: rows, not schema). A script the live
image lacks is refused with the list it has. stdin reaches the script, so `--<key>-file=-` reads it; a
`--<key>-file=<path>` is read on the operator's machine and sent on stdin as `--<key>-file=-` (one per run), so a
secret is on no command line, here or on the server. The exit status is the script's: 0 done (dry run or committed),
1 refused or failed (nothing written), 2 usage.

**`run --local`.** The same script on this machine, against a local or staging database (issue #405), so an app's
wrapper is an npm alias (`"ops": "softure-deploy run --local"`, `"ops:prod": "softure-deploy run --host=app-prod"`)
instead of a second argument parser:

```bash
softure-deploy run --local grant-access --email=a@example.com                        # dry run against DATABASE_URL
softure-deploy run --local grant-access --email=a@example.com --commit               # writes
softure-deploy run --local --url-env=STAGING_DATABASE_URL grant-access --email=a@example.com
```

It runs `scripts/ops/<name>.ts` (the file the image bundles; `--scripts-dir=<dir>` for another folder) with `tsx`
from `PATH`, so an npm script finds the app's own (`--tsx=<program>` for another runner), in the working folder, with
the words after the name as its arguments and stdin forwarded. The script reads the database from the app config, so
`DATABASE_URL` must be set; `--url-env=<NAME>` copies another variable into it for the script. Before it starts, one
line on stderr names the target as `host[:port]/database`, never the user or password. The dry run, `--commit`,
`--help`, the zod check of the arguments and `--<key>-file` stay the script's own, as on the server; only the
checks of the name (kebab-case) and of each word (`--key` or `--key=value`) happen here. The arguments are a list, so
a value with a blank passes, and a `--<key>-file=<path>` is read by the script itself. `--host`, `--port` and `--ssh`
with `--local` are a usage error. The exit status is the script's; an unset `DATABASE_URL`, a script the folder lacks
(listed with the ones it has) or a runner that cannot start is exit 1 with nothing run.

**`report`.** The file travels on stdin (at most 1 MiB) to `psql` in the postgres container, in one transaction
with `default_transaction_read_only=on` and `ON_ERROR_STOP`, as a role that may only read (`REPORT_ROLE` in
`deploy.sh`: `softure_report`, or `--report-role` of `init`; issue #1876). Before each report `deploy.sh` prepares that
role as the postgres service's superuser (`POSTGRES_USER` of `.env.prod`, else `postgres`): it creates it when missing
(LOGIN without a password, so only the container's local socket lets it in) and grants it CONNECT and, in every schema
but the system ones, USAGE and SELECT on all tables and sequences, so a table created since the last report is read
too. On a role it created itself (marked by a comment on the role) it first clears what an earlier report may have
left there: a password, role settings, and the large objects the role owns (a report may create them; each is
removed); that clean-up stays even when the role is then refused. A role it did not create is never changed, and is
refused while it has a password. The default `softure_report` created by 0.7.19 to 0.7.23 carries no mark: it is
adopted while it has no password, owns nothing and has no role settings; otherwise drop it (`DROP OWNED BY
softure_report; DROP ROLE softure_report;` as the superuser, and deploy creates it again) or mark it
(`COMMENT ON ROLE softure_report IS 'softure-deploy report role'`). A role that is a superuser or has another role
attribute, is a member of any role (also without inheriting it), holds any privilege but `SELECT` on a table, a column
or a sequence, may write a large object (also through a grant to every role, or with `lo_compat_privileges` on), holds
a parameter grant (Postgres 15 and later), has default privileges of its own (named in their own error), may use a foreign server or data wrapper or has a user mapping (also one
for every role), owns any object (of any kind, in any database, shared ones too), or may `CREATE` in the database or a
schema is refused, with nothing granted and nothing read: name a role
of its own, never the app's. `CREATE` granted to every role counts too: Postgres 13 and 14 grant it on `public`, so
run `REVOKE CREATE ON SCHEMA public FROM PUBLIC` once there (the default since Postgres 15) and the report runs. So the app's tables and sequences cannot change, whatever the file
sets: an `INSERT`, `UPDATE`, `DELETE` or `nextval` on them fails on the role's privileges. Read only covers the app's
data, not the session's own objects: a file that leaves the read-only transaction may still create temporary tables or
large objects of its own (the next report's role step removes those large objects) or send notifications (`NOTIFY`,
`pg_notify`, which need no privilege) to whatever listens on the database, and since the role step grants `USAGE` on every schema, the report may call any function there that every role may
execute (the default), including one the app declared `SECURITY DEFINER`, which runs with its owner's rights. A file or an argument value holding a backslash is refused before anything
runs: psql would read it as a meta-command (a value too, through an unquoted `:key`), and a report needs none (write
`chr(10)` for a newline, `[0-9]` for `\d`); the CLI refuses both before connecting. Each
`--key=value` is a psql variable (`-` in the key becomes `_`), so values are quoted by psql, never pasted into the SQL:

```sql
-- reports/signups.sql
select date_trunc('day', created_at) as day, count(*) from users where created_at >= :'since' group by 1 order by 1;
```

The output is psql's table; the exit status psql's (3 for a failed statement), or 1 when the role could not be
prepared.

**What a value can hold.** The server splits the command line on blanks and evaluates none of it (no shell, no
expansion), so a value with a blank cannot pass: the CLI refuses it before connecting and points at
`--<key>-file`. Neither command prints `step|` or `result|` lines; the gateway's own refusals are exit 2 (a bad
name or word, before anything runs) or 1 (nothing deployed, the app or Postgres not running, an unknown script); ssh's
own failure is exit 1 with the host named. An app without a database has neither command.

## Testing an operator wrapper

`@softure-ai/deploy/testing` also exports `checkSharedHostCompose`, see [Edge network](#softure-deploy-init).
It puts a fake `ssh` first on `PATH`, so a wrapper around `run` or `report` is tested
without a server (issue #405):

```ts
import { installFakeSsh } from "@softure-ai/deploy/testing";

const ssh = installFakeSsh({ reply: { stdout: "COMMITTED\n", status: 0 } });
try {
  execFileSync("npm", ["run", "ops:prod", "--", "grant-access", "--email=a@example.com", "--commit"], { input: "" });
  expect(ssh.calls).toEqual([
    { args: ["-T", "--", "app-prod", "run grant-access --email=a@example.com --commit"], stdin: "" },
  ]);
} finally {
  ssh.restore();
}
```

- `reply`: `{ stdout, stderr, status }` for every call, or a list used one per call with the last repeating; status
  255 is how real ssh reports its own failure. Default: no output, status 0.
- `calls`: each call's `args` and `stdin`, oldest first, read again on every access.
- `path` (for `--ssh=<program>`), `binDir`, and `env` / `name` options to change another environment object than
  `process.env` or to install it under another program name.
- `restore()` puts `PATH` back and removes the fake's folder. The fake reads stdin to its end, so give the command
  under test a stdin that ends (`input: ""`, or `/dev/null`). It is a bash script: POSIX systems only.

## Pinned actions in the app's workflows

SOFTURE's reusable workflows, composite actions and the templates `init` writes call every third-party action at a full
commit SHA with its release in a comment (`actions/checkout@<sha> # v7.0.1`, issue #1727), so pinning SOFTURE to a
commit pins everything that runs in the app's deploy jobs. `findUnpinnedActions` from `@softure-ai/deploy/testing`
checks the app's own files the same way: it lists every `uses:` of a remote action or reusable workflow whose ref is
not a 40-character SHA, with its line. Local actions (`./...`), `docker://` images and `{{…}}` template placeholders
are skipped; `allowOwners` exempts owners such as the app's own organization.

```ts
import { readdirSync, readFileSync } from "node:fs";
import { findUnpinnedActions } from "@softure-ai/deploy/testing";

it("pins every action to a commit SHA", () => {
  const unpinned = readdirSync(".github/workflows").flatMap((name) =>
    findUnpinnedActions(readFileSync(`.github/workflows/${name}`, "utf8")).map((found) => `${name}:${found.line} ${found.uses}`),
  );
  expect(unpinned).toEqual([]);
});
```

Dependabot's `github-actions` updates keep SHA pins and their version comments current.

## Library

The same steps as functions, for scripts that need them without the CLI:
`findComposeNames`, `findRequiredNames`, `renderEnvFile` (a result value: the text, or the missing and unsafe names),
`readReleaseCommits`, `findPreviousTag`, `toReleaseEntries`, `formatReleaseNotes`, `parseRoadmapItems`,
`selectShippingItems`, `writeReleaseSection`, `readReleaseSection`, `readSection`, `writeSection`, `parseDeployReport`,
`parseServerLines`, `writeReleaseReport`, `toLibpqEnv`, `createBackup`, `createBackupFromStream`,
`selectExpiredBackups`, `selectAgedBackups`, `hasCustomFormatHeader`, `guardSchema`, `guardLedgers`, `readAppJournal`,
`buildLedgerQuery`, `parseLedgerSnapshot`, `buildRowCountQuery`, `parseRowCountSnapshot`, `parseTableList`, `countRows`,
`compareRowCounts`, `parseDeployConfig`, `planServerSettings`,
`runVerify` (an injectable `fetch`), `checkResponse`, `formatVerifyReport`, `parseInitAnswers`, `readAppFacts`,
`planInitFiles` (pure: the files and their text), `writeInitFiles`, `parseIntegrationNote`, `formatIntegrationNote`,
`readJunitCounts`, `readPlaywrightJsonCounts`, `formatContractLines`, `lookupIntegration`, `recordIntegration`,
`runIntegration` (injectable `sleep` and `now`).

An app whose image should carry the guard itself (a host with neither Node nor a helper image) bundles a three-line
script around `withPgClient` and `guardSchema` with esbuild, like its `migrate.mjs`, and runs it from the new image:
`docker run --rm --network host --env DATABASE_URL <image>:<tag> node schema-guard.mjs /app/softure-migrations`.

## Parity with an adopting app's release scripts

The first app that adopted this package had release scripts of its own; they were read side by side with this
package on 2026-10-06 (DF-1; the full comparison is in
[`context/archive/2026-10-06-deploy-fire-parity/research.md`](../../context/archive/2026-10-06-deploy-fire-parity/research.md)).

**In the workflow (DF-11):** the tag must be on the default branch; build arguments, refused when one differs from the
value `.env.prod` holds under its name (the app compared two fixed names; any shared name is compared here);
non-secret values over secrets (the app read variables first for optional names only; here for every name, and the
names taken over a secret are listed); the deploy job's token per release (the app logged in and out on the host;
here a throwaway Docker config leaves the host's login alone).

**In the package:** optional compose names and the header line (`env render`); the release body section and the
roadmap table (`release-notes`); excluded table data, the age limit and the header check (`backup`); method, body and
request headers (`verify`); the origin firewall check (`verify --origin`, DF-13; a failure where the app only warned,
and a TCP handshake where the app's `curl` passed an open origin whose certificate does not cover the IP). Already
here before: names from the compose file, values never printed, mode 0600, the schema guard (stricter than a
migration count), row counts, status, markers, redirects, header and type checks, certificate expiry.

**In `init`'s `deploy.sh` (DF-9):** the read-only `status` command, the file and `.env.prod` restore when a release
fails before the switch, `.env.prod.prev`, the Traefik recreate when `traefik.yml` changed, the tag in `.env.prod`, a
daily cron for the backup age and old images, and the step and result lines the workflow checks. The app's gateway
and its second-stage script inside the image stay one script here: the release ships it (DF-7).

**Added for adoption (#246):** a tested image deployed by digest (`prebuilt-image`), the app ledger in the schema
guard, the `pre-migrate`, `post-up` and `maintain` hooks for the app's own steps, database steps through
`compose exec` for a Postgres without a published port, and `env render` from JSON objects.

**Added for adoption (#310):** the Cloudflare origin lock (`init --cdn=cloudflare`: the firewall script and units,
the range refresh hook, Traefik's `trustedIPs`), the ESM bundle flags in init's `Dockerfile`, `hooks/lib.sh`, and
`env render --min-length` for the secret length checks.

**In the release report (DF-10):** the app's living report as `release-report` and `deploy-report.yml`: a status table
replaced by every run and a deployment history with the newest row on top (time, result, image and digest, backup
file, row counts before and after, verify, run). Different on purpose: times in UTC, not a local zone; no migration
count (no step line carries it); the "what's in it" part is `release-notes`' section, not a third writer.

**Kept different on purpose:** the custom dump format instead of plain SQL with gzip (compressed, restorable table by
table); `row-counts` fails on a drop, not on any change (a sign-up during a release is not a failure); seven dumps
by default instead of ten (`--keep`).

**The integration run (issue #248):** the app's integration scripts and workflow as
`softure-deploy integration run|lookup|record` and `deploy-integration.yml`, with the same contract. Different on
purpose: English names (`integration/<name>`, `refs/notes/integration`), and the suite runs in a job without a write
token. The app's own suite, image build included, stays its `test-command`.

**Stays in the app:** its tag pattern, its gates and integration suite inside the release run, checks of its own
secrets' shape beyond a minimum length, a workflow that rewrites the text above the report (which `--body` keeps) and its IndexNow key. Its
markers inside `<head>` and a 404 that only warns are `verify` keys since 0.1.8 (`within`, `severity`). Its dry
runs, content sync and cron jobs become hooks.

## Compromised host or leaked secret

When a production server may be compromised, or one of its secrets has leaked (a `.env.prod`, a backup of it, a
GitHub secret, a log), assume every secret that server held is known. In this order:

1. **Cut the deploy path.** Issue a new deploy key: `softure-host app add --inventory=<file> --app=<slug>
   --rotate-key` replaces the key's line on the server and the `DEPLOY_SSH_KEY` secret. Check the admin user's
   `~/.ssh/authorized_keys` for lines you did not add.
2. **Decide: clean or rebuild.** A leaked secret on an intact server is rotated in place (steps 3 to 5). A server
   where someone may have run code (an unknown process, a changed file under `/srv/<app>`, an image you did not
   build) is rebuilt: provision a new one with the host playbook and restore the newest verified off-site backup
   ([@softure-ai/backup, "After losing the server"](../../modules/backup/README.md#after-losing-the-server)), then
   rotate everything below before its first deploy. Keep the old server off the network for analysis, not running.
3. **Rotate the database roles.** For each of `softure_app`, `softure_migrator` and `postgres`: set a new password in
   the database (`docker compose --env-file .env.prod exec postgres psql -U postgres`, then
   `\password <role>`; the image's `POSTGRES_PASSWORD` is read only when the data folder is first created), then the
   same value in the `production` secret (`SOFTURE_APP_PASSWORD`, `SOFTURE_MIGRATOR_PASSWORD`, `POSTGRES_PASSWORD`).
4. **Rotate every other secret the compose file requires** (the release renders exactly that list into `.env.prod`):
   the app's own (`AUTH_SECRET` and every `--env` name: mail, Stripe, model provider keys, revoked at the provider
   first), `EDGE_PROOF_SECRET` (`--edge`), `CLOUDFLARE_TUNNEL_TOKEN` (`--tunnel`: refresh the tunnel's token in
   Cloudflare), and the off-site backup's write token (`BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`). The
   age private key never reaches the server, so the backups stay sealed; replace it only if it leaked elsewhere.
5. **Deploy, then end what the old secrets issued.** Run the release workflow for the live tag, so `.env.prod` and the
   containers carry the new values (`.env.prod.prev` still holds the old ones: delete it on the server). Then end the
   users' sessions and tokens: `revokeUserSessions` (@softure-ai/auth) per affected account, or a password reset,
   which also cuts every MCP and API token and OAuth grant issued before it; the token manager's revoke actions and
   `revokeAccessToken` (@softure-ai/mcp-access) for tokens and connected apps. A new `AUTH_SECRET` invalidates what
   the app signed with the old one.
6. **Record it.** Note what leaked, when, and what was rotated, and report a flaw in a package privately
   ([SECURITY.md](../../SECURITY.md)).

## Exit codes

`run` and `report` end with the status of what ran on the server (above). Every other command: `0` done · `1` the command refused (missing names, unknown ref, unreadable or invalid file, a failed dump, a guard
problem, lost rows, a failed verify or smoke check, invalid init answers) · `2` a wrong command line. `integration run` and
`integration lookup` add `3` and `75` ([Integration run](#integration-run)).

## Limitations

- Release notes read only git: no labels, authors or pull request bodies (no GitHub API).
- `backup` writes to a local folder only; copying dumps off the server is the server's job.
- `verify` does not wait for the app to come up; the deploy workflow's health step does.
- Files a release no longer ships stay on the server; remove them by hand.
- A `deploy.sh` generated by 0.1.2 or earlier reads `.env.prod`, not the release archive, and prints no `result|ok`,
  which `deploy-app.yml` requires: copy the new one to the server once by hand (or run `init --force` and copy it),
  then every release ships it.
- A `deploy.sh` older than the registry token copies `.registry-token` next to itself like any other file (the token
  has expired by then): call the workflow with `registry-token: false` until a release has shipped the new script.
- A `deploy.sh` from 0.4.3 or earlier finishes the release that ships its successor itself, so that release cannot need
  anything only the new script does (a new service in the switch, a new step); from the next release on, the shipped
  script runs its own release.
- `init` writes one app per VPS, with Traefik in the app's compose file.
- The end-to-end test stops at the server's forced command: neither the shipped `deploy.sh` nor the `verify` job runs
  there (DF-15).
