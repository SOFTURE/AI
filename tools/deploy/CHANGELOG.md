# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/deploy`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`deploy@x.y.z`).

## Unreleased

- **`deploy-tested-tree.yml`: a skipped or cancelled twin of a passed check no longer hides the pass.** A commit can
  carry two runs of one check name, from two workflow runs for the same push (two `pull_request` events, or a run its
  concurrency group cancelled), and the workflow required every one of them to be a success. In an adopting app two
  releases therefore ran the whole unit suite, about an hour each, although every shard and `coverage` were green on
  the tag's tree. Now a name passed when at least one of its runs succeeded and every other run of that name was only
  `skipped` or `cancelled`. A failed, timed-out, neutral, queued or running run of the name still answers `"false"`,
  and so does a name with no success at all; with a glob, every name it matches needs its own success. A caller gets
  this by moving its `uses:` pins to this release's commit.

## 0.7.30

- **init pins SOFTURE/AI's workflows to the release's own commit.** Without `--workflows-ref`, init wrote every caller
  (`deploy.yml`, `release.yml`, `release-notes.yml`, `checks.yml`, the Cloudflare `backup.yml`) with `uses:` at
  `master`, so whatever reached SOFTURE/AI's master next ran in the app's deploy job with its SSH key and production
  secrets. A published CLI now carries the commit of its release tag `deploy@<version>` (stamped by the release build
  into `dist/release-commit.json`) and pins every caller to it, so the app runs exactly the workflows of the version it
  installed. `--workflows-ref=<sha>` still pins another commit; `--workflows-ref=master` is accepted, by name only, and
  keeps the warning. An existing app whose callers call `master` pins them as
  [Which ref callers pin](README.md#deploy-workflow) says, or regenerates them with a fresh `init --force` into a
  scratch folder and copies the `uses:` lines.
- **README: the app's `--start-period` covers the ops warm-up.** An app that warms its pages with `runWarmUp` from
  `@softure-ai/ops/server` (ops 0.2.8) answers "starting" until they are warm: raise `HEALTHCHECK --start-period` in
  the `Dockerfile` above the warm-up's total limit (60 s by default).

## 0.7.29

- **Health checks probe fast only while a container starts** (#2073). init's compose file and `Dockerfile` probed the
  worker every 10 s, Postgres every 2 s and the app every 15 s for the whole life of the containers; each worker and
  app check starts a Node process, and on a small shared server the worker's checks took about half of an idle worker's
  CPU. Now every check runs every 2 s while the container starts (`start_interval` within a `start_period` of 30 s,
  60 s for Postgres) and every 30 s once it is healthy, so `docker compose up --wait` is as fast as before. A service
  that never becomes healthy now fails the wait after about two minutes instead of about 40 s. `start_interval` needs
  Docker Engine 25 or later; an older engine ignores it and every deploy waits 30 s for the first probe. An existing
  app copies from a fresh `init` (into a scratch folder) the `healthcheck` blocks of `worker` and `postgres` in
  `docker/prod/docker-compose.yml` and the `HEALTHCHECK` line of its `Dockerfile`:

  ```yaml
  healthcheck:
    test: ["CMD", "node", "worker.mjs", "--health"] # or the app's own test, unchanged
    interval: 30s
    timeout: 5s
    retries: 3
    start_period: 30s # 60s for postgres
    start_interval: 2s
  ```

  ```dockerfile
  HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s --retries=3 \
  ```

## 0.7.28

- **Backups leave out the rows of derived tables, with no deploy.json line** (#2053). A module declares them in its
  manifest's `derivedTables` (`@softure-ai/core`) and `softure migrate` (`@softure-ai/db`) marks them in the database.
  New `softure-deploy derived-tables` prints the marked tables (`--less`, `--print-query`, `--stdin`);
  `softure-deploy backup --exclude-derived` adds them to `--exclude-table-data`. `deploy.sh` (regenerate it with
  `init --force`) leaves their rows out of every dump in both access modes, and `verify-backup` does not compare them.
  The first backup after upgrading still holds their rows when the database has no marks yet: the marks come with the
  first migrate of a release on the new `@softure-ai/db`.

## 0.7.27

- **A release keeps only the live and the previous image of the app** (#2022). Once a release is live and healthy,
  `deploy.sh` removes this app's image tags (and its worker image's) other than the live one and the previous one, the
  rollback target, whatever `releases.keep` says; `releases.keep` and `cleanup --keep` now bound only the release
  folders. A rollback to the previous release still needs no pull; an older one is pulled. A failed release removes
  nothing, and the daily `maintain` does the same cleanup as a safety net.
- **This app's build cache goes with it.** The helper image's `RUN` line ends with `# softure-deploy-tools-<name>`,
  and `build-cache` first prunes the records with that mark, so an app never prunes another app's builds by name; the
  host-wide prune of cache unused for 24 hours stays as it was. The new mark changes the helper image's build once, the
  next time it is built.
- **New step `images-prune`** after `build-cache` in a deploy, `maintain` and `cleanup`: `step|images-prune|ok|kept
  <tag> and <previous>, reclaimed about <bytes> bytes (<size>)`. The name is taken for hooks. Take the new `deploy.sh`
  from `softure-deploy init --force` and release it.

## 0.7.26

- **Refreshed base image pins.** `IMAGE_PINS` carries the current digests of the same Postgres 16.16 and 17.12 tags,
  which upstream rebuilt. Migrate: re-run `init --force`, or copy the new digests into the generated files.
- **Production jobs and the server run exactly the pinned CLI** (#1971). The `softure-deploy` bin is a self-contained
  bundle of every dependency, built from SOFTURE/AI's lockfile, so the dependency versions npx resolves are never
  loaded. Every `npx` of the CLIs in the deploy actions, the reusable workflows, the generated `deploy.sh`,
  `backup-verify.yml` and Dockerfiles runs with `--ignore-scripts`, and so does the helper image's `npm install
  --global`. The app's own tools run with `--no-install`: the `deploy-cloudflare` defaults (`build-command`,
  `migrate-command`, `wrangler`), `softure migrate` in the Dockerfile and `backup-verify.yml`, the generated
  `checks.yml` and the `static-command` default of `deploy-release-checks.yml`; a tool the app lacks now fails instead
  of being fetched at its newest release. A Cloudflare app with a database keeps `tsx` in its devDependencies (`init`
  says so). Re-run `init --force` or apply the same flags to the generated files. New guard `findUnpinnedNpx` in
  `@softure-ai/deploy/testing`.

## 0.7.25

- **A report role deploy did not create is refused while it has a password** (#1876). `deploy.sh` cleans up only the
  role it marked, so a password on an unmarked role is now refused with its own error. The default `softure_report`
  created by 0.7.19 to 0.7.23 is adopted (marked) while it has no password, owns nothing and has no role settings;
  otherwise drop it (`DROP OWNED BY softure_report; DROP ROLE softure_report;`, deploy creates it again) or mark it
  (`COMMENT ON ROLE softure_report IS 'softure-deploy report role'`). `lo_compat_privileges` now counts as on for every
  value Postgres reads as on (also prefixes such as `t` or `ye`), and only configuration lines in effect count. Take
  the new `deploy.sh` from `softure-deploy init --force` and release it.

## 0.7.24

- **The report role step cleans up only a role it created** (#1876). `deploy.sh` now marks the report role it creates
  with a comment and clears a password, role settings and large objects only on that role, in a step of its own that
  stays even when the role is then refused; a role it did not create (also one created by 0.7.19 to 0.7.23) is never
  changed and is refused as before when it owns something. Default privileges the role set for itself get their own
  error, and `lo_compat_privileges` is read as a report session gets it (server configuration and database or role
  settings), not as the superuser's session sees it. The README says that a report may send notifications. Take the
  new `deploy.sh` from `softure-deploy init --force` and release it.

## 0.7.23

- **The report role check covers large objects, parameter grants and foreign data** (#1876). `deploy.sh` also refuses
  a report role that may write a large object (granted to it or to every role, or with `lo_compat_privileges` on),
  holds a parameter grant (Postgres 15 and later), may use a foreign server or data wrapper, or has a user mapping
  (also one for every role). Before checking, the role step clears what an earlier report may have left on the role:
  its password, its role settings and the large objects it owns, so one report no longer blocks the next. Take the
  new `deploy.sh` from `softure-deploy init --force` and release it.

## 0.7.22

- **The report role check finds every object the role owns** (#1876). `deploy.sh` now refuses a report role that owns
  any object, of any kind and in any database, shared ones such as databases and tablespaces too, instead of looking
  at a few object kinds of the app's database. It also looks the role up by its exact name, so a `--report-role` with
  capital letters is checked and used as itself (0.7.21 folded it to lower case). The README says that the role step's
  `USAGE` on every schema lets a report call the functions every role may execute there. Take the new `deploy.sh`
  from `softure-deploy init --force` and release it.

## 0.7.21

- **The report role may neither create nor own objects** (#1876). `deploy.sh` also refuses a report role that may
  `CREATE` in the database or in any non-system schema, also through a grant to every role, or that owns a schema,
  relation, function, type or the database; the error names the schema and the fix. Postgres 13 and 14 grant
  `CREATE` on `public` to every role by default: run `REVOKE CREATE ON SCHEMA public FROM PUBLIC` once on such a
  database (the default since Postgres 15), or the report is refused. Take the new `deploy.sh` from
  `softure-deploy init --force` and release it.

## 0.7.20

- **`report` refuses a backslash in an argument value** (#1876). A `--key=value` whose value holds a backslash is
  refused by `deploy.sh` (exit 2, nothing run) and by `softure-deploy report` before connecting, as a SQL file holding
  one already was: psql reads an unquoted `:key` as input. The CLI now also refuses a SQL file holding a backslash
  before connecting. Take the new `deploy.sh` from `softure-deploy init --force` and release it.
- **The report role check refuses every write path** (#1876). `deploy.sh` now also refuses a report role that is a
  member of any role (also without inheriting it), or holds any privilege but `SELECT` on a table, a column or a
  sequence (column grants, `REFERENCES`, `TRIGGER`, `MAINTAIN` on Postgres 17, `USAGE` or `UPDATE` on a sequence). The
  `softure_report` role it creates passes as before. The README states what read only covers: the app's tables and
  sequences, not a session's own temporary tables or large objects.

## 0.7.19

- **`report` reads through a role that can only read** (#1876). `deploy.sh report` no longer reads as the app's role:
  before each report it prepares `softure_report` (or the role `--report-role` names) as the postgres service's
  superuser, granting it CONNECT and, in every schema but the system ones, USAGE and SELECT on all tables and
  sequences, and runs the file as that role. Read only now rests on the role's privileges, not only on session
  settings. A role that is a superuser, has another role attribute, belongs to a role that writes or reaches server
  files or programs, or may change any table is refused with nothing read. A SQL file holding a backslash is refused
  before anything runs: psql would read it as a meta-command (write `chr(10)` for a newline, `[0-9]` for `\d`).
  `init` no longer derives the report role from the compose file's `DATABASE_URL`, and its warning about a URL without
  a role is gone.
  - Migrate: take the new `deploy.sh` from `softure-deploy init --force` (or the diff of the template) and release it.
    An app that passed `--report-role=<its app role>` drops the flag (or names a new role): the report refuses a role
    that can write.

## 0.7.18

- **Apps on one host keep each other's helper image** (#1852). The helper image `deploy.sh` builds on a host without
  Node is now the app's own repository, `softure-deploy-tools-<name>:<version>[-pg<major>]`, and the `tools-images`
  step of `cleanup`, `maintain` and a release lists and removes only its tags. Before, every app shared the name
  `softure-deploy-tools`, so one app's nightly cleanup removed another app's image, and that app's database step
  started in the same minute failed (`docker run` exit 125, no off-site copy that night). Each call in the image also
  builds it again when `docker run` exits 125 and runs once more; a call fed through stdin (a restore) is not repeated.
  - Migrate: take the new `deploy.sh` from `softure-deploy init --force` (or the diff of the template) and release it;
    the first database step builds the image under the new name once. The old `softure-deploy-tools:*` tags are no
    longer removed by any app on this version: once every app on the host runs 0.7.18 or later, remove them by hand
    (`docker image ls softure-deploy-tools`, then `docker image rm softure-deploy-tools:<tag>` for each).
- **Refreshed base image pins.** `IMAGE_PINS` carries the current digests of the same Node 22.24.0 and Postgres
  15.20 to 18.7 tags (rebuilt upstream images); `init --force` writes them.

## 0.7.17

- **A release frees the disk itself.** Once the new tag is live (after the `post-up` hooks), `deploy.sh deploy` runs
  the cleanup's image steps with `releases.keep`: this app's image tags (and its worker image's) without a kept
  release folder, the old `softure-deploy-tools` images, dangling images and build cache unused for 24 hours, then
  reports `disk-after`. The live tag and the rollback target (the previous tag) always stay, and only this app's
  repositories are listed. Before, old tags went only at the nightly `maintain`, so a host with heavy images filled up
  between a release and the next night.
  - Migrate: none needed. An app with heavy images sets `"releases": { "keep": 2 }` in `deploy.json` to keep the live
    and the previous tag only. Take the new `deploy.sh` from `softure-deploy init --force` (or the diff of the
    template); the deploy prints five more step lines.

## 0.7.16

- **Pinned Traefik and cloudflared** (#1768). The compose file `init` writes runs its own Traefik as
  `traefik:v3.5.6@sha256:…` instead of `traefik:v3.5`, and the tunnel's connector as
  `cloudflare/cloudflared:2026.12.0@sha256:…` (was `2026.10.1` without a digest), so a moved upstream tag cannot reach
  the container that reads the Docker socket and terminates TLS. Both are in `IMAGE_PINS` (`traefik`, `cloudflared`)
  and refreshed with the other pins before each release; `TEMPLATE_VERSIONS` no longer carries `traefik` and
  `cloudflared`.
  - Migrate: optional. Take the two `image:` lines from the new version's output (or `softure-deploy init --force`);
    an app that guards its compose file reads `IMAGE_PINS.traefik` and `IMAGE_PINS.cloudflared`.

## 0.7.15

- **Pinned base and database images** (#1732). The files `init` writes no longer build or run floating major tags: the
  `Dockerfile`'s `ARG NODE_IMAGE`, the worker Dockerfile's builder and `WORKER_BASE_IMAGE`, the compose file's
  `postgres` and `deploy.sh`'s helper image name an exact version with the digest of its index
  (`node:22.24.0-alpine@sha256:…`, `postgres:16.16@sha256:…`), so a release cannot pull an untested upstream image
  into the containers that hold the app's secrets. The pins (`IMAGE_PINS`, Postgres 13 to 18) are refreshed before
  each release (`npm run image-pins -w @softure-ai/deploy`), so the package bump carries a reviewed image bump.
  - Migrate: optional. Regenerate the files (`softure-deploy init --force` for each, or take the pinned lines from the
    new version's output) and add Dependabot's `docker-compose` entry ([README](README.md#pinned-base-images)).
- **Third-party actions are pinned to commit SHAs** (#1727). The reusable workflows (`deploy-app.yml`,
  `deploy-integration.yml`, `deploy-release-checks.yml`, `deploy-release-image.yml`, `deploy-report.yml` and the
  rest), the `deploy`, `deploy-cloudflare` and `playwright-chromium` actions and the Cloudflare templates `init`
  writes call `actions/*` and `docker/*` at a full commit SHA with the release in a comment instead of a moving major
  tag, so an app that pins SOFTURE to a commit pins what runs in its deploy jobs too. Each pin is the commit its major
  tag pointed to, so nothing runs differently. A repository test keeps every pin in place.
  - New: `findUnpinnedActions(text, { allowOwners })` in `@softure-ai/deploy/testing` lists an app's own `uses:`
    lines that are not pinned to a SHA ([Pinned actions](README.md#pinned-actions-in-the-apps-workflows)).
  - Migrate: an app that generated the Cloudflare workflows can pin them the same way (`softure-deploy init --force`
    for those files, or edit the `uses:` lines); nothing breaks if it does not.

## 0.7.14

- **The generated production stack runs with least privilege** (security review). Every service of
  `docker/prod/docker-compose.yml` drops all Linux capabilities and cannot gain privileges through a setuid binary;
  Postgres adds back only `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID` and `SETUID`, Traefik only `NET_BIND_SERVICE`;
  Traefik and `migrate` run with a read-only root, like `cloudflared` already did. The app and the worker keep a
  writable root (Next's incremental cache, worker tools).
  - Migrate: init keeps an app's compose file, so copy the `cap_drop`, `cap_add`, `security_opt` and `read_only`
    lines from a fresh `init` output into it and deploy.
- **README: "Compromised host or leaked secret"**, the response to a breached server or a leaked production secret
  (deploy key, clean or rebuild, every secret to rotate, sessions and tokens), linked from `SECURITY.md`.

## 0.7.13

- **The helper image builds for every Postgres major again** (#1673). On a host without Node, `deploy.sh` built
  `softure-deploy-tools:<cli>-pg<major>` from the floating `node:22-alpine` with `apk add postgresql<major>-client`;
  `node:22-alpine` is now Alpine 3.25, which no longer packages `postgresql16-client`, so a Postgres 16 app failed its
  next deploy once its image was gone (a neighbour's `maintain` removes other apps' tools images). The image now
  starts from the official `postgres:<major>-alpine` (that major's `pg_dump`, `pg_restore`, `psql`) with Node copied
  from `node:22-alpine`: no Alpine package, checked for 13 to 18. A database app's `deploy`, `maintain` and `cleanup`
  build a missing image first, in a step of its own, so a failure reads
  `result|failed|tools-image|cannot build the helper image <tag> (its output is above); …` instead of "cannot read
  the release's deploy.json", and the tail of the build's output goes to stderr instead of `/dev/null`.
  - Migrate: regenerate `docker/server/deploy.sh` (`softure-deploy init --force` for that file, or take it from the
    new version's output) and deploy; a host with Node is unaffected.

## 0.7.12

- **`integration run` waits for the app's pre-push hook** (#1604). The push of `integration/<name>` (and
  `integration record`'s push of the notes) gets 60 minutes instead of 2: the push runs the app's `pre-push` hook,
  which in an adopting app runs the unit suite for about 20 minutes, and the 2-minute limit killed it before the run
  could start (`git gave no answer within 120 s`). Reads of the remote keep 2 minutes. `integration run` logs
  `pushing <sha> to <ref> (the app's pre-push hook runs first)` before the push.
  - Migrate: nothing; drop a manual `workflow_dispatch` of the integration workflow that stood in for the run.

## 0.7.11

- **`init`'s `deploy.yml` writes the deploy's report into the release** (#1569). The generated caller (VPS host) ends
  with the `report` job of `examples/deploy.yml`: it calls `deploy-report.yml` at `--workflows-ref`, after the deploy
  whatever its result, so every release gets its `## Deployments` table. Before, only the Cloudflare caller and the
  example had it. `init` warns when it keeps a `.github/workflows/deploy.yml` that calls no `deploy-report.yml`.
  - Migrate: an app set up with `init` adds the `report` job of `examples/deploy.yml` to its `deploy.yml` (pinned
    like its other `uses:` lines), or regenerates the file with `init --force`.

## 0.7.10

- **`deploy-tested-tree.yml` also reads the tag's own commit and older pull requests.** It answers `tested: "true"`
  when the named checks succeeded on the tag's commit itself (a release gate dispatched on the release branch before
  the tag was cut), and when the last merged pull request changed only ignored folders and ran no named check, it
  walks back to older merged pull requests (at most 5) while their merge commit still has the tag's tree outside the
  ignored folders. In an adopting app the skip had answered `false` on every release: the last pull request was an
  archive or a package bump without the suite, and a release gate's green run on the very same commit was not read.
  Output `head-sha` is the tag's commit when that answered, with an empty `pull-request`.
  - Migrate: nothing; move the `uses:` pin to this release's commit.

## 0.7.9

- **`publicPaths` in `deploy.json`; verify checks only public paths** (#1435). `init` writes `publicPaths` from the
  app's modules (`/api/health`, the MCP and OAuth endpoints of `@softure-ai/mcp-access`, the unsubscribe page and
  route of `@softure-ai/mailing`) and verifies `/` only with the new `--public` flag (then `publicPaths: ["/"]`) or
  when the app has no health route, so an app behind Cloudflare Access or its own login passes its first release.
  `verify` names a route answered by a redirect to a login (Cloudflare Access or a login/sign-in page): `/x is behind
  a login; list it in publicPaths or remove it from verify`. `softure-host app add` turns `publicPaths` into Access
  bypasses.
  - Migrate: add `publicPaths` to `deploy.json` (every path that must answer without a login) and remove from
    `verify.routes` the routes behind a login. A public app adds
    `"publicPaths": ["/"]`. Nothing else changes; a `deploy.json` without `publicPaths` stays valid.

- README: "Running the CLI" says where `npx softure-deploy` works (inside an app that depends on the package) and
  gives the scoped, pinned form for everywhere else, `npx --yes --package @softure-ai/deploy@<version> softure-deploy`
  (#1436).
  - Migrate: nothing.

- **The edge network's name comes from the server at deploy time** (#1429): `init --edge=<network>` writes
  `${EDGE_NETWORK:-<network>}` in the top-level external network and in `traefik.docker.network`. A repository or
  `production` variable `EDGE_NETWORK` (which `softure-host app add` now sets from the inventory's `edge.network`) reaches
  `.env.prod` through `env render`, so one generated file deploys to servers whose shared Traefik runs in another
  network; without it the app joins `<network>` as before.
  - Migrate (optional): an app generated with an older `init --edge` that wants this writes
    `${EDGE_NETWORK:-<network>}` in both places of `docker/prod/docker-compose.yml` by hand and sets the variable
    (or re-runs `softure-host app add`). Nothing changes for an app that keeps the literal name.
- **`checkSharedHostCompose` resolves compose interpolation** (#1429): string values have `${NAME:-default}`,
  `${NAME-default}` and, when the new `env` option sets it, `${NAME}` resolved before the rules run, so a file with
  `${EDGE_NETWORK:-proxy}` passes with `edgeNetwork: "proxy"` and `env: { EDGE_NETWORK: "web" }` checks it for a
  server whose network is `web`. Required forms (`${NAME:?}`) stay as written.
  - Migrate: an app test that substituted the variable before calling the guard can drop that step.

## 0.7.8

- **`integration lookup` says when it reads local notes only:** a remote it cannot reach prints
  `cannot reach origin (…); reading the local notes` on stderr, and with no result stored locally it exits 1
  (`cannot reach origin (…) and no result for … is stored locally`) instead of 3, so a caller never reads a network
  failure as "no result". `run` logs a failed fetch of the main branch before comparing `new-red` with its last
  fetched state.
  - Migrate: nothing, unless a script treats exit 3 of `lookup` as the only "nothing usable" answer: exit 1 now also
    means the remote was unreachable.
- **No stack trace on an unexpected failure:** a git or file system error no command expected ends the CLI with one
  line, `softure-deploy <command>: <git's last stderr line or the error's first line>` (credentials in URLs masked),
  and exit 1.
  - Migrate: nothing.
- **`backup` has time limits:** `pg_dump` runs with `--lock-wait-timeout=30000`, `PGCONNECT_TIMEOUT=10` unless the URL
  sets `connect_timeout`, and is stopped after 60 minutes (`timeoutMs` of `createBackup`); each ends the backup as
  failed (`pg_dump did not finish within … s and was stopped`), so a table locked by another session no longer holds
  the deploy.
  - Migrate: nothing.
- **`integration run` tells a lost remote from a slow run:** each failed fetch of the result notes is logged with
  git's reason, and a wait in which no fetch reached the remote exits 1 (`cannot reach origin for the result (…); the
  run on … may still be in progress`) instead of 75. A remote that has no notes yet counts as reached. A failed fetch
  before the push stops the run (`cannot reach origin (…); the run did not start`), so an older note on the commit
  can never pass for the new run's result.
  - Migrate: nothing.
- **Time limits for the database and git steps:** `schema-guard` and `row-counts` connect with a statement limit of
  10 minutes, a lock wait limit of 30 s and a client query limit (also through `withPgClient`), so a lock held by a parallel
  migration fails the step instead of hanging it. `integration run`, `record` and `lookup` give each fetch, push and
  `ls-remote` 2 minutes; a remote that stalls counts as unreachable.
  - Migrate: nothing.
- **`integration` names git's reason** when the remote refuses or cannot be reached (`origin refused … (! [remote
  rejected] … (pre-receive hook declined))`), with any credentials of the remote URL masked. `record` retries only a
  push that lost a race to another run; any other refusal fails at once.
  - Migrate: nothing.
- **`countRows` refuses a name that is not a table name** (`table` or `schema.table`, lower snake case) before it
  runs any query, as `buildRowCountQuery` already did.
  - Migrate: nothing for names from `parseTableList` or `deploy.json`; a library caller passing other names gets a
    `RangeError`.
- **Release notes fail on a git error** instead of reading it as a first release: `findPreviousTag` returns null only
  when no tag matching the glob is merged into the commit.
  - Migrate: nothing.

## 0.7.7

- **`init --host=cloudflare`: the weekly `backup-verify.yml` reports a failed check (#1386).** With `issues: write`, a
  failed run creates the `backup-verify` label and opens one issue with the run's link (assigned to the repository's
  owner where GitHub allows it) or comments on the open one; a green run closes them. GitHub alone mails a failed
  scheduled run only to whoever last edited its cron line. An app that ran `init` before copies the two last steps and
  the permission from a freshly generated file.

## 0.7.6

- **`deploy-tested-tree.yml`:** when the pull request's newest commit does not carry the tag's tree outside
  `ignore-prefixes` with every named check green (its last push changed only `context/`, so the pull request's own
  checks skipped the suite), it now tries the 10 earlier commits of that pull request, newest first, and answers
  `"true"` for the first that does. Output `head-sha` names that commit. Any API failure or truncated tree still answers
  `"false"`.
- Migrate: none; bump the pins to the `deploy@0.7.6` commit.

## 0.7.5

- **`guard-in-job` (#1375):** an opt-in input of `deploy-release-checks.yml` and `deploy-app.yml` (default `false`, so
  nothing changes without it) that runs the guard job's steps at the start of the job that does the work, instead of
  a job of its own billed a whole minute. In `deploy-release-checks.yml`, `prepare` is skipped for a tag unless it
  builds the list of several unit shards, and `static` and `unit` check the tag pattern and the tag's branch before
  their checkout. In `deploy-app.yml` (with `deploy: false`; refused with `deploy: true`), the `check inputs` job is
  skipped and `build` validates the inputs and refuses a stray tag first, putting out `release` and `sha` itself. A
  stray tag still fails before anything of the app is checked out or built, only after that job's runner started.
  `examples/deploy-pipeline.yml` sets it on the `static` and `build` calls.
- Migrate (optional): add `guard-in-job: true` to the `static` call (one shard or `unit: false`) and to the `build`
  call (`deploy: false`) of `.github/workflows/deploy.yml`.

## 0.7.4

- **`deploy-tested-tree.yml` (#1373):** a reusable workflow that answers `tested: "true"` when a release tag's tree
  equals, outside `ignore-prefixes` (default `context/`), the newest commit of the last merged pull request, and every
  check run `check-names` names (names or globs) succeeded on that commit. Any doubt answers `"false"` and the job
  stays green. The caller skips its unit suite on `"true"`: `unit: ${{ needs.tested.outputs.tested != 'true' }}`.
  Its job needs `contents`, `pull-requests` and `checks` read. README "Skip a suite the pull request passed";
  `examples/deploy-pipeline.yml` uses it.
- Migrate (optional): add the `tested` job to `.github/workflows/deploy.yml` and pass its answer to the unit checks;
  `check-names` are the check runs of the app's pull request workflow.

## 0.7.3

- `init --host=cloudflare` for an app with a database writes an `alias` into `wrangler.jsonc` that points
  `@electric-sql/pglite` and `drizzle-orm/pglite` at `@softure-ai/db`'s refusing stand-in, the one `withDatabaseBuild`
  already gives the Next bundle. Without it, `wrangler deploy` bundled the PGlite branch of `@softure-ai/db/request`
  (imported by `worker.ts`) and failed in an app that does not install PGlite.

## 0.7.2

- **Edge proof for `init --edge` (#1329):** an app on a shared edge network could be reached around its router by any
  container on that network, which then chose its own `CF-Connecting-IP` and with it its rate-limit key. The router
  now runs the middleware `<name>-edge-proof` first, setting `X-Softure-Edge-Proof` to the new required secret
  `EDGE_PROOF_SECRET`, and the app gets the same secret; init prints `next` lines for the secret and for wrapping the
  resolver in `edgeProofIp` (`@softure-ai/security` 0.2.10). README "Edge network".
- **`checkSharedHostCompose` rule `edge-proof-missing`:** a router that passes requests to a service of the file (not an
  `@internal` one, such as the `www` redirect) without a `headers` middleware setting the proof header, directly or in
  a chain. Option `edgeProofHeader` (default `X-Softure-Edge-Proof`, exported as `DEFAULT_EDGE_PROOF_HEADER`;
  `false` skips the rule); not checked with `ingress: "tunnel"`.
- Migrate, for an app deployed with `--edge` (its compose file is its own; init does not change it):
  1. add to the app's labels
     `traefik.http.middlewares.<name>-edge-proof.headers.customrequestheaders.X-Softure-Edge-Proof=${EDGE_PROOF_SECRET:?}`
     and put `<name>-edge-proof` first in `traefik.http.routers.<name>.middlewares`;
  2. add `EDGE_PROOF_SECRET: ${EDGE_PROOF_SECRET:?}` to the app's `environment` and pass the secret in
     `.github/workflows/deploy.yml` like the others (an `EDGE_PROOF_SECRET: ${{ secrets.EDGE_PROOF_SECRET }}` line
     under `env:` and the name in `secret-names`);
  3. set `EDGE_PROOF_SECRET` in the `production` environment (`openssl rand -hex 32`);
  4. wrap the resolver: `clientIp: edgeProofIp({ resolver: cloudflareIp(), secret: process.env.EDGE_PROOF_SECRET })`.
  An app that already sets a proof header of its own passes its name as `edgeProofHeader` to the guard (and as
  `header` to `edgeProofIp`); one that cannot yet passes `edgeProofHeader: false` until it migrates.

## 0.7.1

- With `@softure-ai/observability` among the app's dependencies, the Cloudflare `worker.ts` wraps its fetch with
  `withObservability` from `@softure-ai/observability/workers` (the health route left out of the traces when the app
  has ops), so a move to Cloudflare keeps the request spans and the logs' trace ids that `registerObservability` gives
  on Node and skips in a Worker. Without a database no `worker.ts` is written, and init says to wrap the fetch by hand.
- `init` no longer warns about `serverExternalPackages` when the Next config uses `withDatabaseBuild` from
  `@softure-ai/db/next-config`, and on `--host=cloudflare` it warns when a database app's config does not use it: a
  Worker needs `pg` bundled with its socket, which a `serverExternalPackages` entry prevents.
- The Cloudflare `worker.ts` template (RP-10) registers `cloudflare:sockets` for `pg` (`registerCloudflareSockets`)
  and passes the request scope's `waitUntil` to OpenNext's handler, so streamed rendering and `after()` work keep the
  request database open until they finish. A new `cloudflare-sockets.d.ts` types that import, and the OpenNext
  import uses `@ts-ignore`: the file is missing before the first build and typed after it, so `@ts-expect-error`
  failed the app's typecheck once `.open-next/` existed.
- **Cloudflare Workers as a host (RP-8, docs/07-runtime-providers.md):** `init --host=cloudflare --domain=<host>`
  writes `wrangler.jsonc` (`nodejs_compat`, the custom domain, OpenNext's assets, Smart Placement or
  `--placement-region`, the Hyperdrive binding with `--hyperdrive-id`, the jobs Cron Trigger, `secrets.required` from
  `--env`), `open-next.config.ts`, a `worker.ts` that runs OpenNext's handler inside the request database and the jobs
  tick, the migrate script, a caller workflow and `deploy.json`. Every VPS flag is refused with it, and `--image` is
  required only on a VPS.
- **The `deploy-cloudflare` action** (`SOFTURE/AI/.github/actions/deploy-cloudflare`) checks the inputs and that the
  tag's commit is on the release branch, builds, migrates from the runner with the direct database URL, deploys the
  Worker with its secrets as one version (`wrangler deploy --secrets-file`, a mode-600 file removed in every case),
  verifies with `deploy.json`, runs `wrangler rollback` after a red verify and writes the `deploy-report` artifact
  `deploy-report.yml` reads. The VPS files and the deploy action are unchanged.
- **Off-site backups on Cloudflare (RP-9):** with a database, `init --host=cloudflare` also writes
  `.github/workflows/backup.yml` (nightly, the `production` environment) and `backup-verify.yml` (weekly, the
  `backup-verify` environment). The nightly caller runs the `backup-cloudflare` action
  (`SOFTURE/AI/.github/actions/backup-cloudflare`), which dumps the database over its direct URL with the matching
  `pg_dump` and runs `softure-backup run`: the same encrypted objects, the same `backup.runs` row and the same gauges
  as `maintain` on a VPS.

## 0.7.0

- **Encrypted off-site copies of the nightly backup (#1210):** with a database, `maintain` runs the new step
  `offsite-backup` right after `backup` (and `backup-data`): when `.env.prod` sets `BACKUP_S3_BUCKET`, the new dump and
  data archive are encrypted with age to a public key and uploaded to an S3-compatible bucket with a write-only token by
  `@softure-ai/backup`'s CLI, and the run is recorded in the app's `backup.runs` table. Without `BACKUP_S3_BUCKET` the
  step prints `step|offsite-backup|ok|not configured` and starts nothing, so an app that does not adopt it sees one more
  line and no other change. A failed upload lets the later steps run and fails `maintain` at the end
  (`result|failed|offsite-backup|<message>`). The helper tools image now installs `@softure-ai/backup` too, and
  `offsite-backup` is a taken hook name.
- `init` writes an `x-offsite-backup` block of optional names (`${BACKUP_S3_…:-}`, `${BACKUP_AGE_RECIPIENT:-}`) into the
  compose file of an app with a database, so `env render` puts them into `.env.prod` when the deploy job has them.
  An existing app re-runs `init --force` for `docker/server/deploy.sh` and `docker/prod/docker-compose.yml` (or copies
  the new parts from a fresh `init`), adds `@softure-ai/backup` with its migration, passes the settings to the deploy
  job (see the backup package's README) and commits; the next release installs the script.

## 0.6.0

- **Configurable release retention and an on-demand server cleanup (#1171):** `deploy.json` takes `releases.keep`
  (default 5, from 2 to 50), which `init` now writes; a release removes the release folders beyond it once its settings
  are read (the previous tag's always stays), instead of a fixed 5 before them. The new forced command
  `cleanup [--keep=<n>] [--commit]`, sent by `softure-deploy cleanup --host=<ssh host>`, is a dry run unless
  `--commit`: it names and sizes the release folders and this app's (and its worker's) image tags beyond the newest
  `<n>`, the `softure-deploy-tools` images other than the script's, dangling images and build cache older than 24
  hours, and reports `df` and `docker system df` before and after (`step|disk-before|…`, `step|disk-after|…`). The live
  tag, the rollback target and every image a container uses stay; another project's images, containers and volumes
  are never touched. The daily `maintain` runs the same steps with `--commit`: its `images` step now reads
  `removed <n>, about <bytes> bytes`, followed by `releases`, `tools-images`, `dangling` and `build-cache` lines, and the
  dangling images it removes are those older than 24 hours.
- An existing app re-runs `init --force` for `docker/server/deploy.sh` (or copies it from a fresh `init` in a scratch
  folder), adds `"releases": { "keep": <n> }` to `deploy.json` when 5 is too many, and commits both; the next release
  installs the script on the server. Without `releases` in `deploy.json`, nothing changes but the cleanup steps. An app
  without a database whose `deploy.json` has `releases` but no hooks now runs the CLI at the `settings` step (`npx`,
  or the helper image on a host without Node).
- Hook names `plan`, `disk-before`, `releases`, `tools-images`, `dangling`, `build-cache` and `disk-after` are taken by
  these steps; a `deploy.json` hook with one of them is refused.

## 0.5.1

- **The first release passes with `data.backupPaths` on a new data volume (#1001):** `deploy.sh` no longer fails the
  release at `backup-data` when a listed folder does not exist in the volume yet. A one-off `app` container lists
  which listed paths exist, `tar` archives only those, and the step line names the rest
  (`step|backup-data|ok|data-<stamp>.tar.gz (skipped <paths>)`, or `step|backup-data|ok|skipped <paths>` with no
  archive when none exists). A path that exists and fails to archive still stops the release.
- An app generated by 0.5.0 that sets `data.backupPaths` re-runs `init --force` (or copies `back_up_data` from
  `docker/server/deploy.sh` of a fresh `init` in a scratch folder) and commits the new `deploy.sh`; the next release
  installs it on the server. Until then, creating the listed folders in the volume (owned by uid 1001) works around it.
- **The worker starter bundles a worker that imports marketing-kit (#995):** the esbuild command of the Dockerfile
  `init --worker-dockerfile` writes keeps `@softure-ai/marketing-kit` external. Bundled, the kit's footage blocks failed
  the image build (`No loader is configured for ".node" files` from `@resvg/resvg-js`, `Could not resolve
  "chromium-bidi/..."` from `playwright-core`), and the kit resolves hyperframes and gsap at run time through
  `createRequire(import.meta.url)`, which needs it in `node_modules` (the runtime stage already copies them).
- An app generated by 0.5.0 adds `--external:@softure-ai/marketing-kit` to the `npx --yes esbuild@...` command in its
  worker Dockerfile (e.g. `docker/worker.Dockerfile`), next to the other `--external:` flags; nothing else changes.

## 0.5.0

- **A worker image of its own, a data volume and worker limits (#948):** `init --worker-dockerfile=<path>` runs the
  `worker` service from `<image>-worker:${TAG}` and writes a starter Dockerfile there (a glibc builder that bundles
  `worker.mjs`, a runtime `FROM ${WORKER_BASE_IMAGE}`, uid 1001); `deploy-app.yml` takes it as the input
  `worker-dockerfile`, builds and pushes that image next to the app's with the release tag (outputs `worker-image`,
  `worker-digest`; refused with `prebuilt-image` and `e2e`), and `deploy.sh` pulls both and cleans up both in
  `maintain`. `init --data-volume=<mount path>` mounts one named volume `app-data` at that path in `app` and `worker`,
  created owned by uid 1001 in both images (the root for `@softure-ai/files`' `createLocalStorage`).
  `--worker-cpus`, `--worker-memory` and `--worker-tmpfs` set the worker's `cpus`, `mem_limit` and a `/tmp` tmpfs.
- **Data backup:** `deploy.json` `data.backupPaths` lists folders of the data volume that `deploy.sh` archives right
  after each database backup (`backups/data-<stamp>.tar.gz`, `0600`, the same retention; step `backup-data`).
- **`checkSharedHostCompose` `dataVolume: { mountPath }`:** `app` and `worker` mount one named volume there
  (`data-volume-missing`, `data-volume-bind`, `data-volume-split`).
- An app with a heavy worker or files on disk re-runs `init --force` with the new flags (or copies the worker service,
  the volume lines and the Dockerfile `mkdir`/`chown` line from a fresh `init` in a scratch folder), sets
  `WORKER_BASE_IMAGE` in its worker Dockerfile, adds `worker-dockerfile` to its `deploy.yml` build job when it copied by
  hand, points `createLocalStorage({ root })` below the mount path, and lists what must survive in
  `data.backupPaths`. Nothing changes for an app that sets none of them.
- **The app's own build info fields in the smoke check (#922):** `softure-deploy smoke --expect-file=<json>` compares
  each field the JSON object names (text, number, boolean or null, strict equality) with the build info the app
  answers (`@softure-ai/ops`'s `fields` option), one row per field; a missing field or another value fails. The deploy
  action and `deploy-app.yml` take it as the input `build-info-expect` (a JSON object, validated; needs
  `build-info-path`).
- **`smoke-result` output:** the deploy action and `deploy-app.yml` answer `passed`, `failed` or `skipped`, so a later
  job (e.g. one that moves the release's items from `done_code` to `done`) can gate on
  `needs.<job>.outputs.smoke-result == 'passed'`.
- **`softure-deploy changelog --fields=<column>,...`** copies the named roadmap columns into each item's `fields`
  (e.g. the finding numbers an item closes). Without it the JSON is unchanged.
- An app with its own smoke check moves to `build-info-path` + `build-info-expect` with the values its build measures
  (an earlier job's output), gates its later jobs on `smoke-result`, and passes `--fields` to `changelog` for extra
  columns. Nothing changes for a caller that sets none of them.

## 0.4.10

- **Cloudflare Tunnel (#905):** `init --tunnel` publishes the app through a Cloudflare Tunnel of its own compose project
  instead of a Traefik: a pinned `cloudflared` (`read_only`, `cap_drop: ALL`, `no-new-privileges`) on its own network
  `tunnel`, the token as the required secret `CLOUDFLARE_TUNNEL_TOKEN`, the app with `traefik.enable=false` and
  `depends_on` the tunnel, no Traefik service, rules file or port. init prints the steps it leaves to the owner (the
  tunnel and its public hostname `http://app:3000`, the secret, the security headers the app now sends itself); the
  README has them with a `next.config` headers snippet. `--tunnel` refuses `--edge`, `--cdn`, `--acme-email`, `--www`
  and `--paths` other than `/`. `CLOUDFLARE_TUNNEL_TOKEN` is no longer accepted in `--env`.
- `checkSharedHostCompose` (`@softure-ai/deploy/testing`) takes `ingress: "tunnel"`: no `edge-network-missing`; instead
  `edge-network-joined` (a network names the edge one) and `traefik-routing` (any `traefik.*` label but
  `traefik.enable=false`). The default `ingress: "edge"` checks as before.
- The comments of the generated `deploy.sh` name the Traefik step as "only with its own Traefik". Nothing to do for an
  app generated earlier.

## 0.4.9

- The content of 0.4.8, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.4.8

- **Smoke check after a deploy (#878):** `softure-deploy smoke <url> --tag=<tag> [--commit] [--deployed-at]
  [--path=/api/health/build] [--headers-file]` reads the app's build info (`@softure-ai/ops`) and fails when it
  answers another release, another commit or a process started before the deploy. `deploy-app.yml` takes
  `build-info-path` and runs it after verify; the deploy action takes `build-info-path`, `build-info-headers` and
  `deployed-at` and has a new output `sent-at`. The job summary gets `Smoke check: passed` or `failed`, and a failed
  smoke check is a failed verify in the release report. Empty `build-info-path` (the default) changes nothing.
- The build jobs of `deploy-app.yml` and `deploy-release-image.yml` pass the commit as the build argument
  `SOFTURE_BUILD_COMMIT`; a caller's own `SOFTURE_BUILD_COMMIT` in `build-args` is refused. A Dockerfile without the
  `ARG` ignores it.
- `init` writes `SOFTURE_RELEASE: ${TAG}` on the app service of the compose file and `ARG SOFTURE_BUILD_COMMIT` before
  `npm run build` in the Dockerfile. An app generated earlier adds both lines (or re-runs `init --force`).
- `softure-deploy changelog [--roadmaps=2] [--out=<file>]` writes the newest roadmaps' `done` and `done_code` items
  (id, change id, status) as JSON, for the build info route's changelog.

## 0.4.7

- **A release cuts and reports on a self-hosted runner without the GitHub CLI (#686):** the jobs that call `gh`
  (`deploy-cut-release` → `cut`, `deploy-report` → `report`, `deploy-release-notes` → `notes`, `deploy-cancel-run` →
  `cancel`, `deploy-integration` → `record`) no longer stop at `gh: command not found`. When the runner has no `gh`,
  the step "Set up the GitHub CLI" downloads GitHub CLI 2.103.0 for Linux x64 or arm64, checks it against its pinned
  SHA-256, unpacks it into `$RUNNER_TEMP` for that job and puts it on `PATH`, with no `sudo`. Any other platform, a
  missing `curl` or `tar`, a failed download or a wrong checksum fails the step with a message that names the cause.
  Nothing to do for an app on GitHub's hosted runners, which have `gh`. An app's own steps that call `gh` on a
  self-hosted runner install it themselves (README "Runner").
- **Bundles that include `@softure-ai/observability` 0.4.0 load again (#681):** the esbuild banner of the `Dockerfile`
  written by `init` imports `createRequire as __bundleCreateRequire`, so it no longer collides with observability's own
  top-level `createRequire` import (`SyntaxError: Identifier 'createRequire' has already been declared` when
  `migrate.mjs`, `worker.mjs` or an `ops/<name>.mjs` bundles `startObservability`). An app generated earlier replaces
  the banner of each esbuild command in its `Dockerfile` with
  `--banner:js="import { createRequire as __bundleCreateRequire } from 'module'; const require = __bundleCreateRequire(import.meta.url);"`
  (or re-runs `init --force`); README "Bundled for plain Node" explains why.
- **Jobs on a reused self-hosted runner get the whole commit (#687):** a runner that keeps its work directory between
  jobs kept the sparse checkout of an earlier job (`deploy-release-checks.yml`'s `prepare` checks out only
  `package.json`), so the next job's full checkout left just those files and `setup-node` failed with "Dependencies
  lock file is not found". Every job of the reusable workflows that checks out now empties the workspace first, as a
  hosted runner does. Nothing to change in the caller; a job fails, naming the workspace, when it cannot remove a file
  there (another user's, e.g. a container's volume). The app's own jobs on such a runner need an ephemeral runner or a
  job-started hook that empties the workspace (README "Runner").
- **An integration run deletes its ref again (#684):** `deploy-integration.yml`'s step "Delete the integration ref"
  called `DELETE repos/<owner>/<repo>/git/heads/<branch>`, which is not an endpoint: GitHub answered 404, every
  `integration/*` run ended red after storing its note, and the ref stayed. The step now calls
  `git/refs/heads/<branch>`. Nothing to change in the caller; delete the `integration/*` branches earlier runs left
  behind (`git push origin --delete integration/<name>`, or the repository's Branches page).

## 0.4.6

- **The runner is the caller's choice (#670):** every reusable workflow takes the input `runs-on`, JSON: one label
  (`'"ubuntu-latest"'`, the default) or an array of labels (`'["self-hosted","linux"]'`), and every job runs there.
  Each job checks the value first and refuses an object, an empty array, an empty label or a number, naming
  `runs-on`. Nothing to do for an app that stays on GitHub's hosted runners; README "Runner" lists what a self-hosted
  runner has to provide and why a public repository must not use one.

## 0.4.5

- **A pull request's checks cost less (#627):** `deploy-release-checks.yml` skips `prepare` when there is no tag and
  one shard (a pull request's run), so the job no longer bills a minute for seconds of work; `static` and each `unit`
  shard check the inputs themselves first, and the output `sha` is the caller's commit. With a tag or several shards
  nothing changes. The new input `static-cache-paths` (default empty, no cache) keeps files such as `.eslintcache`
  and `*.tsbuildinfo` between runs of `static`; pass them with a command that writes them (`eslint --cache`,
  `tsc --incremental`), README "Release checks". Nothing to do for an app that wants neither.
- **A failed release attempt stops at once (#628):** a release pipeline no longer pays for jobs after one part has
  failed, nor finds a missing deploy secret after an hour of green checks. New, all opt-in:
  `deploy-cancel-run.yml` (cancels the calling run; a watcher job per part calls it with `actions: write`),
  `deploy-release-checks.yml`'s `fail-fast` (a red shard cancels the others), `deploy-app.yml`'s `build: false` (the
  check job alone) and output `sha` (the tag's commit), and the deploy action's `preflight` (the SSH values and
  `.env.prod` checked, nothing sent). Before every send the action now checks the SSH values the same way, so an empty
  secret, a key with a passphrase or known hosts without the server fail with the input's name instead of an ssh
  error. An app adopts it by replacing its deploy caller with
  [`examples/deploy-pipeline.yml`](examples/deploy-pipeline.yml) (its app URL, secrets and check commands carried
  over), README "Fail fast". Nothing changes for an app that keeps its caller.

## 0.4.4

- **A release runs the `deploy.sh` it ships (#621):** `deploy.sh` installs its successor by a rename and used to
  finish the release itself, so a release whose new script starts a new service (0.4.3's switch adds `worker`) was
  run by the old script: the service never started, and the deploy still reported `result|ok`. Now, after the archive
  checks and before anything is installed, a running script whose release ships a different `deploy.sh` hands the
  whole release to it (same command, same archive, the lock kept, from a copy in the run's temporary folder) and ends
  with its status; the step and result lines are the shipped script's. A shipped script without the hand-off (older
  than this version, e.g. a rollback to an old tag) is run by the running copy as before. An app adopts it in three
  steps:
  1. bump `@softure-ai/deploy` to this version and take the new `docker/server/deploy.sh`: re-run `init --force`
     into a scratch folder and copy that file, or apply the template's diff to a script the app changed (the
     `HANDOFF_FROM` lines, `take_lock`, and the hand-off block after the archive's reserved-name check);
  2. ship it in a release that needs nothing else from the new script: that release is still run by the old copy,
     which installs the new one; every later release is run by the script it ships;
  3. an app already hit by the issue (a `worker` service with no container after moving to 0.4.3) starts it once by
     hand with the live tag, `flock .deploy.lock docker compose --env-file .env.prod --file docker-compose.yml up
     --detach --wait --no-deps worker` in `/srv/<name>/`, or publishes one more release (the 0.4.3 script installed
     by the last one starts it).

## 0.4.3

- **The worker's health check asks its loop (#610):** with `@softure-ai/jobs` 0.1.3 or later (installed, else the
  lowest version of the app's range), `init` writes `scripts/worker.ts` with
  `healthFile: "/tmp/softure-jobs-worker.alive"` and the `worker` service's check
  `test: ["CMD", "node", "worker.mjs", "--health"]`, which fails when the loop has not reached the database for five
  poll intervals (at least 30 s), not only when the process is gone. With an older jobs it keeps the PID 1 check and
  warns. An app with a worker upgrades `@softure-ai/jobs` first, then changes the `runJobWorkerProcess` call in its
  `scripts/worker.ts` to `await runJobWorkerProcess({ config, handlers, healthFile: "/tmp/softure-jobs-worker.alive" });`
  and the worker's `healthcheck.test` in `docker/prod/docker-compose.yml` (and its integration compose file, if that
  runs the worker) to `["CMD", "node", "worker.mjs", "--health"]`; the interval, timeout, retries and start period stay.
  Or it re-runs `init --force` into a scratch folder and copies both.
- **`checkSharedHostCompose` in `@softure-ai/deploy/testing` (#600):** a guard over the production compose file of an
  app that runs next to another stack's Traefik (`init --edge`). It returns the violations as values (rule, service,
  message): the edge network joined only as `external: true` and never changed, no `ports` or `network_mode: host`,
  every Traefik router, middleware and service named `<prefix>` or `<prefix>-...`, `traefik.docker.network` on the
  edge network, and no router that serves a bypass path (`/mcp`, `/oauth`) behind an auth or allow-list middleware or
  without a `Host` matcher. New runtime dependency: `yaml`. Nothing changes for an app that does not call it. An app
  with its own guard replaces it:
  1. bump `@softure-ai/deploy` to this version;
  2. in its infrastructure test, call
     `checkSharedHostCompose(readFileSync("docker/prod/docker-compose.yml", "utf8"), { edgeNetwork, namePrefix, bypassPaths })`
     and expect `[]`;
  3. delete the hand-written guard and the tests that only cover the rules above (keep tests of anything app-specific).
  A loopback-published Postgres port fails `host-ports`: drop it and set `database.access` to `compose-exec`.
- **The worker service has a health check (#609):** `init` gave the `@softure-ai/jobs` worker
  `healthcheck: disable: true`, and Docker Compose fails `up --wait` on such a service ("container …-worker-1 has no
  healthcheck configured"), so every deploy of an app with a worker failed at the switch, and so did an integration
  stack started with `up --wait`. The service now checks that PID 1 (`node worker.mjs`) is alive. An app with a
  `worker` service replaces its `healthcheck` block in `docker/prod/docker-compose.yml`, and in its own integration
  compose file if that has one, with:

  ```yaml
  worker:
    healthcheck:
      test: ["CMD", "node", "-e", "process.kill(1, 0)"]
      interval: 10s
      timeout: 5s
      retries: 3
      start_period: 10s
  ```

  Or it re-runs `init --force` into a scratch folder and copies the `worker` service. Nothing else changes.

## 0.4.2

- **`cloudflare-ranges` reads a Traefik static config file (#560):** the hook `init --cdn=cloudflare` writes looked
  for `forwardedHeaders.trustedIPs` only in the compose file's flags, so an app with Traefik's static configuration in
  `traefik.yml` or `traefik.toml` got a false warning on every run. It now takes `--traefik-static-config <path>`
  (relative to the compose file's folder) and checks every `trustedIPs` list of that file instead (YAML block or flow
  lists, TOML arrays); a missing range is still a warning, and so is a file it cannot read or one without
  `trustedIPs`. An unknown argument fails the hook. Without the option nothing changes. An app that runs a forked
  hook for this reason:
  1. copies the hook again from `init --cdn=cloudflare` of this version (or applies the template's diff) to
     `docker/prod/hooks/cloudflare-ranges.sh`;
  2. adds the option to both hooks of `deploy.json`:
     `{ "name": "cloudflare-ranges", "run": ["bash", "hooks/cloudflare-ranges.sh", "--traefik-static-config", "traefik/traefik.yml"] }`
     and the same `run` for `cloudflare-ranges-daily` (the path is the app's own static config, relative to the
     compose file's folder, which the release ships to the server).
- **`maintain` test-restores its backup (#561):** a new `verify-backup` step of the generated `deploy.sh`. On the
  Sunday run by default it counts `database.rowCountTables` (less `excludeTableData`, whose rows the dump leaves out)
  right before the backup, restores the new dump with `pg_restore --exit-on-error` into the throwaway database
  `softure_verify_backup` of the same Postgres (as the `postgres` service's superuser, in both access modes), compares
  the restored counts (none may be lower) and drops the database again. A dump that does not restore or holds fewer
  rows fails the maintain run with `result|failed|verify-backup|<message>`. `deploy.json` takes
  `database.verifyBackup`: `"weekly"` (default), `"daily"` or `"never"`. `server-settings` writes `verify-backup` and
  `verify-tables` for the script; `verify-backup` is a built-in step name, so a hook can no longer take it.
- `row-counts --compare` fails with `row-counts: lost rows or tables: …` (it said "the deploy lost rows or tables").
- **Migration for #561 (an app with a database):** `deploy.sh` belongs to the app, so nothing changes until the app takes
  the new script:
  1. Bump `@softure-ai/deploy` to this version (the generated script pins the CLI it calls, and only this version's
     `server-settings` writes the verify files).
  2. Take the new `docker/server/deploy.sh`: `softure-deploy init --force` and keep the app's own edits, or copy from
     this version's `templates/docker/server/deploy.sh.tmpl` the `VERIFY_DATABASE` constant, the `verify_*` variables,
     the `drop_verify_database` line in `finish`, the two `verify_*` reads in `load_settings`, the functions from
     `count_rows` to `verify_backup` (`count_rows` now takes `--config=…` or `--tables=…` first, so the two calls in
     the deploy part change too) and the `backup`/`verify-backup` block of `maintain`.
  3. Optional: set `database.verifyBackup` in `deploy.json` (`"daily"` to see it run on the next maintain, `"never"`
     on a host without disk for a second copy of the database).
  4. The next release installs the script; check the Sunday maintain in `journalctl -t <name>-maintain` for
     `step|verify-backup|ok|<dump file>`.

## 0.4.1

- **`init --edge=<network>` (#516):** for an app that runs as a second compose project next to another stack's
  Traefik. init writes no Traefik service, no `traefik.yml` and no `letsencrypt` volume; the app joins the external
  network and its own, and is published with labels (router, `websecure`, resolver `letsencrypt`, security headers,
  the optional `www` redirect, all named after the app). The generated `deploy.sh` switches `app` alone and has no
  `traefik` step. Refused together with `--cdn` or `--acme-email`; with a database a warning names the Postgres
  loopback port both stacks would publish. Without `--edge` the files are the same as before, but for the next point.
- **The switch starts the worker (#516):** `deploy.sh` ran `compose up … traefik app`, which never started the
  `worker` service (nothing depends on it), so a release left the previous worker running. The switch now names
  `worker` for an app that has one. An app that ran `init` with the worker adds ` worker` to the `compose up` line of
  its `docker/server/deploy.sh` (after `traefik app`).
- **Health wait options (#516):** the deploy action takes `health-status` (the status that counts as up, default
  `200`; a redirect is not followed, so `302` passes a host behind a sign-in) and `health-headers` (masked
  `Name: value` lines sent with the health request only, e.g. a Cloudflare Access service token). Without them the
  wait is the same 200 check.

## 0.4.0

- **Breaking (#476): no whole secrets context.** CodeQL (`actions/excessive-secrets-exposure`) flags `toJSON(secrets)`
  and `secrets[<computed name>]`: either hands the runner every secret of the job, `github_token` and the deploy key
  included. `deploy-app.yml` no longer has either:
  - `secrets-from-environment: true` is refused by the check job, and the inputs `ssh-host-secret`, `ssh-user-secret`,
    `ssh-private-key-secret`, `ssh-known-hosts-secret` and `verify-env-secret` are removed (passing one fails the call
    as an unknown input). The verify job no longer runs in `environment`.
  - A caller with `secrets-from-environment` migrates as in 0.3.0 (the four steps below): `deploy: false` on the
    `deploy-app.yml` job and one job per environment that runs the deploy action. A caller that passes named secrets,
    or already runs the deploy action, changes nothing for this point.
- **The deploy action takes the app's secrets by name:** a new input `secret-names` lists the secrets the step's `env:`
  holds, so the caller writes one line per secret instead of `app-secrets: ${{ toJSON(secrets) }}`, and its own
  repository's CodeQL scan has nothing to flag. Only the listed names are read; an empty value counts as unset (the
  compose file's check names a required one). A name the runner owns (`PATH`, `HOME`, `CI`, `NODE_*`, `NPM_CONFIG_*`,
  `GITHUB_*`, `RUNNER_*`, `ACTIONS_*`, `INPUT_*`), one the render step sets itself, a repeat, or `secret-names` next to
  a non-empty `app-secrets` is refused by name, never by value. `app-secrets` keeps working unchanged.
  To move an app from `app-secrets: ${{ toJSON(secrets) }}` (optional, recommended):
  1. In each environment job's deploy action step, add `env:` with one line per secret the compose file uses
     (`${NAME:?}` and the optional `${NAME:-…}` ones the app sets): `NAME: ${{ secrets.NAME }}`.
  2. Replace `app-secrets: ${{ toJSON(secrets) }}` with `secret-names:` listing the same names, separated by spaces or
     newlines. Keep `app-vars: ${{ toJSON(vars) }}` (variables, not secrets).
  3. Pin the action and `deploy-app.yml` to the commit of the release tag carrying this change.
  [`examples/deploy-environments.yml`](examples/deploy-environments.yml) shows the result.
- **`init`'s caller passes secrets by name (#486):** the `.github/workflows/deploy.yml` that `softure-deploy init`
  writes, and [`examples/deploy.yml`](examples/deploy.yml), no longer pass `app-secrets: ${{ toJSON(secrets) }}` to
  `deploy-app.yml`. They call it as `build` with `deploy: false`, then a job `deploy` with `environment: production`
  runs the deploy action, each secret the compose file requires in the step's `env:` and `secret-names` (init fills in
  the names from the compose file it writes). The secrets may live in the repository or in the `production`
  environment. An app that ran `init` before keeps working unchanged; to clear the CodeQL alert in its repository
  (optional, recommended), replace the `deploy` job of its `.github/workflows/deploy.yml`:
  1. Rename the job `deploy` to `build`, add `deploy: false` under its `with:`, and delete its whole `secrets:` block
     (with `deploy: false` the check job refuses every secret). Move `app-vars` out of `with:` (step 3).
  2. Add a job `deploy` with `needs: build`, `runs-on: ubuntu-latest`, `timeout-minutes: 30`,
     `environment: production`, `concurrency: { group: deploy-production, cancel-in-progress: false }` and
     `permissions: { contents: read, packages: read }`.
  3. Give it one step, `uses: SOFTURE/AI/.github/actions/deploy@<the same ref as deploy-app.yml>`, with `env:` holding
     `NAME: ${{ secrets.NAME }}` for every name of the old `app-secrets` comment ("reach .env.prod: …"), and `with:`
     `release: ${{ needs.build.outputs.release }}`, `image: ${{ needs.build.outputs.image }}`,
     `digest: ${{ needs.build.outputs.digest }}`, `ssh-host`, `ssh-user`, `ssh-private-key`, `ssh-known-hosts`,
     `origin-address` and `verify-env` from the same secrets as before, `secret-names:` listing the `env:` names, and
     `app-vars: ${{ toJSON(vars) }}`.
  4. A `report` job that called `deploy-report.yml` with `needs: deploy` takes `needs: [build, deploy]` and
     `if: ${{ always() && needs.build.result == 'success' }}`.
  Running `init --force` on a scratch copy of the app prints the same file with the app's names filled in;
  [`examples/deploy.yml`](examples/deploy.yml) is the result for two secrets.

- `init` adds a job worker for an app that depends on `@softure-ai/jobs` (and `@softure-ai/db`), issue #471:
  `scripts/worker.ts` (calls `runJobWorkerProcess` with the app's handlers), its esbuild bundle `worker.mjs` in the
  image, and a `worker` service in `docker/prod/docker-compose.yml` from the same image (`node worker.mjs`, the app's
  environment, health check off, `stop_grace_period: 30s`, after `migrate`). Apps without `@softure-ai/jobs` get
  byte-identical files. An app that already ran `init` adds the three parts by hand or re-runs `init --force` on those
  files (see the README, `softure-deploy init`).
- **Pinned callers say they are pinned (#473):** with `init --workflows-ref=<sha>`, the header comments of the
  generated `deploy.yml`, `checks.yml`, `release.yml` and `release-notes.yml` say the callers are pinned to that commit
  and are moved together on an upgrade; the "pin a commit SHA" advice and the `git ls-remote` hint are written only
  when they call `master`. Only comments change: an app that already ran `init` may keep or hand-edit its comments.

## 0.3.0

- **Per-environment secrets (#468):** the composite action `SOFTURE/AI/.github/actions/deploy` renders `.env.prod`,
  sends the release over SSH, verifies it and writes `deploy-report` inside the caller's own job, so a job with
  `environment: <name>` deploys with that environment's `secrets` and `vars`. This works for an app outside the SOFTURE
  organization too, where `secrets: inherit` passes nothing to `deploy-app.yml`, and for several environments
  (production and dev) from one build. `deploy-app.yml` takes `deploy` (default `true`): `false` checks and builds
  only and returns the checked values as the workflow output `release`, which the action reads. With `deploy: false`
  the check job refuses secrets and the deploy-only inputs. `deploy-app.yml`'s own deploy and verify jobs now run the
  same action from the workflow's commit; callers that keep one `uses:` line change nothing.
  [`examples/deploy-environments.yml`](examples/deploy-environments.yml) is the caller to copy. To migrate an app:
  1. In the deploy caller, add `deploy: false` to the `deploy-app.yml` job and drop its `secrets:` (or
     `secrets: inherit`), `secrets-from-environment`, the `ssh-*-secret` inputs, `origin-address(-var)` and
     `verify-env-secret`.
  2. Add one job per environment: `needs: <build job>`, `environment: <name>`, `permissions: { contents: read,
     packages: read }`, a `concurrency` group per environment, and the step
     `uses: SOFTURE/AI/.github/actions/deploy@<sha>` with `release: ${{ needs.<build job>.outputs.release }}`, the
     `DEPLOY_SSH_*` secrets, `app-secrets: ${{ toJSON(secrets) }}`, `app-vars: ${{ toJSON(vars) }}` and, where used,
     `origin-address` and `verify-env`. A second environment also sets `app-url`, `environment` and `report: false`.
  3. Move the runtime secrets and `DEPLOY_SSH_*` into each GitHub environment (switches into its variables).
  4. Point `deploy-report.yml`'s job at `needs: [<build job>, <reporting environment job>]` with
     `if: ${{ always() && needs.<build job>.result == 'success' }}`.
  Pin `deploy-app.yml` and the action to the same commit, the one of the tag `deploy@0.3.0`.

## 0.2.2

- `release-notes --roadmap=auto` finds the roadmap itself (issue #465): `context/foundation/roadmap.md` while it exists,
  else the roadmaps archived to `context/foundation/archive/<YYYY-MM-DD>[-N]-roadmap.md` since the previous tag, read at
  `--to`. Finding none is no table and exit 0, so a release made after the roadmap was closed no longer fails with
  ENOENT. An explicit path behaves as before. A release workflow can pass `--roadmap=auto` and drop its own fallback.

## 0.2.1

- **Caller change (#462):** `deploy-integration.yml`'s `test` job takes `packages: read`, so a `registry-token` set from
  the caller's `GITHUB_TOKEN` pulls a private prebuilt image instead of failing with `manifest unknown`. Every caller
  must grant `packages: read` (next to `contents: write`), or GitHub refuses the run at start; `examples/integration.yml`
  does. The workflow is called at `master`, so this applies from the merge, before any npm release.

## 0.2.0

- **Breaking (#446):** the `pl` dictionary is gone; release notes and the release report are English only
  (`--locale=en`, `deployMessages.en`), and `deploy-report.yml` takes `locale: en` only.
- `deploy-release-notes.yml` takes `keep-report` (boolean, default `false`): it writes `body`, then the current body from
  its first `<!-- softure-deploy:` marker on, unchanged, so editing the owner's text no longer wipes the sections
  `release-notes` and `report` wrote (issue #436). A body carrying a marker is refused; a release without one is
  replaced whole. The `release-notes.yml` caller (`init`, `examples/`) exposes `keep-report` with default `true`; an
  app that ran `init` before copies it from `examples/release-notes.yml`.
- A verify route takes `warnOn: { status: [...] }`: a response with a listed status is a `WARN` row and the route's
  other checks are skipped, while every other mismatch keeps the route's severity (issue #434). An optional resource
  such as the Web Bot Auth key directory warns while it is a 404 and fails on a login page or a 500. A listed status
  on a `forEach` source warns the same way; the schema refuses an empty or repeated list and the route's own status.
- A verify header check takes `{ "startsWith": "<text>" }` next to the string, list and `null` forms: the value must
  begin with the text, case-insensitive, so a Web Bot Auth `signature-input` that must start with
  `binding0=("@authority";req)` no longer passes when that text appears later (issue #441). It may also be an item of
  a list. A plain string keeps its substring meaning, so existing configs do not change.

## 0.1.11

- `softure-deploy run --local <script> [args]` runs the ops script an image bundles (`scripts/ops/<name>.ts`) on this
  machine with `tsx`, against `DATABASE_URL` (`--url-env=<NAME>` for another variable), so an app's wrapper that
  switched between production and a local database is an npm alias (issue #405). The script keeps its own dry run
  and `--commit`; the CLI names the target `host/database` on stderr first. `--scripts-dir` and `--tsx` override the
  folder and the runner. The remote `run --host=…` is unchanged.
- `@softure-ai/deploy/testing` exports `installFakeSsh({ reply })`: a fake `ssh` first on `PATH` that records each
  call's arguments and stdin and answers with scripted output and status, for testing operator wrappers without a
  server (issue #405).
- `softure-deploy help` lists `run` and `report`.
- `deploy-release-checks.yml`, a reusable workflow for the checks every app kept in its own YAML (issue #406):
  `prepare` (the tag matches `tag-pattern`, `vYYYY.MM.DD[-N]` by default, and its commit is on the release branch;
  without a tag, the caller's commit), `static` (`static-command`) and `unit` split into `shards` jobs with
  `SHARD_INDEX` and `SHARD_COUNT`; it reads the repository only. `deploy-release-image.yml` then builds the checked
  commit, pushes `<image>:sha-<sha>` and outputs `prebuilt-image` by digest for `deploy-app.yml`. README "Release
  checks" shows the `checks` and `image` jobs ahead of a deploy.
- `deploy-release-notes.yml` replaces one release's body from a `workflow_dispatch` (`tag`, `body`), for an agent that
  cannot edit releases through the API (issue #406).
- `init` writes two more callers, pinned by `--workflows-ref` like the others: `.github/workflows/checks.yml` (`static`
  on pull requests, the unit tests on demand or with the `run-tests` label, `next typegen` before `tsc`) and
  `.github/workflows/release-notes.yml`. An app that ran `init` before copies them from `examples/`.

## 0.1.10

- `init --report-role=<role>` (answer `reportRole`) names the Postgres role `deploy.sh`'s `report` reads as
  (`REPORT_ROLE`), for an app whose compose file takes the whole `DATABASE_URL` from a variable or whose app role has
  another name (issue #383). It is checked like the role init reads from a kept compose file and wins over it and over
  `softure_app`, also with `--force`. Without it nothing changes; the warning for an unreadable role now names the
  flag.

## 0.1.9

- `deploy-integration.yml` takes three inputs an app's own integration workflow had (issue #368):
  - `artifact-paths`: paths or globs inside the repository, one per line, uploaded as the `integration-failure`
    artifact (kept 7 days) when the suite is red or the job fails, e.g. Playwright's `test-results/**`.
  - `sparse-checkout`: gitignore-style patterns (cone mode off) for the test and record jobs' checkouts; empty, the
    default, checks out the whole tree as before.
  - `node-cache`: `npm` (default) or `yarn` caches the package manager's downloads through `setup-node`; `""` turns
    it off. The cache needs the lockfile in the repository: a caller without `package-lock.json` sets `node-cache: ""`.

## 0.1.8

- `verify` takes the checks an app kept in a shell script (issue #309):
  - `severity: "warn"` on a route, and `verify.originSeverity: "warn"` for the `--origin` row: a failed row prints
    `WARN`, the summary adds `, N warned`, and the run still passes. Default `fail`, as before.
  - `sha256` on a route (`sha256:<hex>` or the bare hex): the SHA-256 of the response's exact bytes must match.
  - `within: "head"`: `contains`, `excludes` and `count` look only between `<head>` and `</head>`.
  - `count: { "<marker>": n }`: the marker occurs exactly n times.
  - `forEach` instead of `path`: `{ "sitemap": "/sitemap.xml", "match": "/blog/" }` checks the route for every
    matching `<loc>`, `{ "index": "/.well-known/agent-skills/index.json" }` for every entry of an Agent Skills index,
    each against the entry's `digest`. Each entry is a row, requested on the verified URL's origin with the route's
    request headers; an unreadable source or no entry is one failed row naming it.
  - `webBotAuth` on a route (issue #341): each request of the route, a `forEach` source and its entries included, is
    signed with Web Bot Auth (RFC 9421, Ed25519, tag `web-bot-auth`, the profile `@softure-ai/agent-ready` signs
    with). `keyEnv` names the variable holding the seed (default `WEB_BOT_AUTH_PRIVATE_KEY`), `agent` the
    `Signature-Agent` origin (default the verified URL's origin). An unset or malformed variable fails the route
    with its name and sends nothing; the key never reaches `deploy.json` or the report. `runVerify` takes `env`
    (default `process.env`); `readWebBotAuthKey` and `getWebBotAuthHeaders` are exported.
  - For TypeScript callers: `VerifyRoute.path` is optional (a `forEach` route has none), and `ObservedResponse` takes
    an optional `sha256`.
- `integration run`, `lookup` and `record` print one `flaky: <test>` line per test that passed only on a retry, after the
  `new-red` lines (issue #308). The note stores them as `flaky`, a key written only when there are some, so the 0.1.7
  CLI still reads every note without flaky tests.
- `integration record --results=<file> [--format=junit|playwright-json]` also reads Playwright's JSON reporter output
  (`.json` is read as Playwright when `--format` is left out); `--junit=<file>` works as before. JUnit names flaky
  tests only from Surefire's `<flakyFailure>` and `<flakyError>`. `--fail-on-flaky` stores red and exits 1 when the
  report names a flaky test.
- `--notes-ref=refs/notes/<name>` (`run`, `lookup`, `record`) and `--ref-prefix=<prefix>/` (`run`, `record`) keep an
  app's existing notes ref and branch prefix, so its main-branch baseline and `new-red` carry over.
- `deploy-integration.yml` takes `results-report` and `results-format`, `notes-ref`, `ref-prefix`, and a prebuilt-image
  mode for a release workflow: `image` (`<registry/name>@sha256:<digest>`, pulled before the app's code runs, with the
  optional `registry-token` secret), `expected-origins` and `fail-on-flaky`, handed to the set-up and suite commands as
  `INTEGRATION_IMAGE`, `INTEGRATION_EXPECTED_ORIGINS` and `INTEGRATION_FAIL_ON_FLAKY`; a tag push is accepted with
  `image`. The uploaded report's artifact is now `integration-results`.
- `init --cdn=cloudflare` locks the origin to Cloudflare (issue #310): `docker/server/cloudflare-only.sh` with its
  `.service` and `.path` units, which root installs once, lets only Cloudflare's ranges reach ports 80 and 443
  (iptables `DOCKER-USER`, IPv6 through `DOCKER-USER` or `INPUT`); `docker/prod/hooks/cloudflare-ranges.sh`, run as the
  `post-up` hook `cloudflare-ranges` and the `maintain` hook `cloudflare-ranges-daily`, keeps the ranges file current;
  Traefik keeps forwarded headers from Cloudflare's ranges only (`forwardedHeaders.trustedIPs`). init prints the two
  steps it leaves to the owner (root's install, the `DEPLOY_ORIGIN_IP` secret for `verify --origin`).
- init's `Dockerfile` bundles `migrate.mjs` and the ops scripts with `--alias:server-only=./.esbuild/empty.mjs` and a
  `createRequire` banner, so a `server-only` data layer and CJS dependencies run in the ESM bundles. An app generated
  before adds both flags and the `.esbuild/empty.mjs` line (README, "Bundled for plain Node").
- init writes `docker/prod/hooks/lib.sh` for the app's hooks: `fail`, `compose`, `env_value` and `require_min_length`.
- `env render --min-length=NAME=N` (repeatable) refuses a value shorter than N characters, naming the variable only;
  `deploy-app.yml` passes them from its new `secret-min-lengths` input.
- `deploy-app.yml` hands variables to the verify step (issue #357), e.g. the key a `webBotAuth` route signs with: the
  optional secret `verify-env` (a JSON object of text values by name) or, with `secrets-from-environment`, the input
  `verify-env-secret` (an environment secret holding the same object; the verify job then runs in `environment`, which
  asks again when that environment has required reviewers, and reads only that secret). Each value is masked and reaches `softure-deploy verify` only. A name the verify step or
  the runner sets itself is refused (`verify-env` by the check job, the environment secret by the verify step), as are
  each form on the other path and both with an empty `deploy-config`.
  Without them nothing changes. The example caller and the one `init` writes pass `verify-env` from the repository
  secret `DEPLOY_VERIFY_ENV` (unset passes nothing).

## 0.1.7

- `init` reads an existing `docker/prod/docker-compose.yml`: `deploy.sh`'s tools image carries the `pg_dump` of the
  `postgres` service's major (`postgres:17-alpine` → `-pg17`, `postgresql17-client`) instead of a fixed 16, and
  `report` reads as the role of the `app` service's `DATABASE_URL` instead of a fixed `softure_app` (a compose file
  `--force` replaces keeps the major, and `softure_app`). A value init cannot read there is a warning naming the default.
- `init --workflows-ref=<sha>` pins both callers' `uses:` to that commit of SOFTURE/AI; without it they call `master`
  and a warning prints how to get the commit of the `deploy@<version>` release. The callers, the examples and the
  README no longer name `deploy-workflows-v1`, a tag that never existed.
- `deploy-app.yml` takes `secrets-from-environment: true` (with `environment` and `secrets: inherit`): the deploy job
  renders `.env.prod` from its own secrets, where the environment's win over the repository's, and sends with the
  secrets `ssh-host-secret`, `ssh-user-secret`, `ssh-private-key-secret` and `ssh-known-hosts-secret` name (defaults
  `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_SSH_KNOWN_HOSTS`). Secrets behind an environment's
  deployment policy reach the release without repository-level copies. `origin-address-var` takes the verify job's
  origin address from an `app-vars` entry. Without the flag nothing changes, except that the named secrets are no
  longer `required: true`: the check job names a missing one before anything is built.

## 0.1.6

- A `verify` header check also takes a list of texts (`"vary": ["accept", "accept-encoding"]`): the header value must
  contain every item, case-insensitive; each item is one check in the route's row. A text and `null` work as before.

## 0.1.5

- `deploy-app.yml` takes `prebuilt-image` (`<image>@sha256:<digest>` from the `image` repository): an image the app
  already tested is tagged with the release tag and deployed as it is, never rebuilt.
- `schema-guard --app-journal=<file> [--app-ledger=<schema.table>]` also refuses an image whose own migration journal
  (drizzle's) lists fewer migrations than the app ledger ran.
- `backup --stdin`, `schema-guard --stdin` and `row-counts --stdin` read what `pg_dump` and `psql` printed elsewhere,
  so the CLI needs no connection; `schema-guard --print-query` and `row-counts --print-query` print the statement.
- `env render --from-json-env=<NAME>` (repeatable) takes the values from JSON objects such as `toJSON(secrets)`, a
  later one over an earlier one.
- `deploy.json` adds `database.access` (`host` or `compose-exec`), `database.appMigrations`,
  `database.excludeTableData` and `hooks` (`pre-migrate`, `post-up`, `maintain`, the last with an optional cron
  `schedule`); `server-settings` writes them out for `deploy.sh`.
- `init`'s `deploy.sh` reads the release's `deploy.json` in a new `settings` step, runs the hooks, `maintain <hook>` on
  a hook's own crontab line, and with `compose-exec` runs `pg_dump` and `psql` in the `postgres` service. The CLI before this
  version refuses a `deploy.json` with these keys: move `deploy.sh` and `deploy-cli-version` to this version together.
- `integration run`, `integration lookup` and `integration record`: the remote integration run of the SOFTURE skills
  (`integration.remote` and `integration.lookup` in `context/workflow.json`). `run` pushes `integration/<name>` and
  waits for the result note on the commit (exit 0 green, 1 red, 75 no result in time); `lookup` prints a stored result
  (0 green, 1 red, 3 none); both print `integration:`, `counts:`, `run:`, `red:` and `new-red:` lines.
- `deploy-integration.yml` and `examples/integration.yml`: the CI side, which runs the app's suite on the pushed
  commit, stores the result under `refs/notes/integration` and deletes the ref.
- `softure-deploy run --host=<ssh host> <script> [--commit] [args]` runs an `@softure-ai/ops/scripts` script of the
  live image in the app container on the server, and `softure-deploy report --host=<ssh host> <file.sql> [--key=value]`
  a SQL file through `psql` in one read-only transaction, each argument a psql variable (issue #247). Both go
  through `init`'s `deploy.sh`, which answers `run` and `report` with a database; a `--<key>-file=<path>` is read
  locally and sent on stdin.
- `init`'s `Dockerfile` bundles every `scripts/ops/<name>.ts` into `/app/ops/<name>.mjs`. An app generated before
  adds the lines shown in the README, "Ops scripts and reports on the server".

## 0.1.4

- `init` warns when the app depends on `@softure-ai/db` and its `next.config.*` does not list `"@softure-ai/db"` in
  `serverExternalPackages` (the `@softure-ai/db` README, §2 Installation), next to the `standalone` warning.
- `deploy-app.yml`'s check and pack steps also run with bash 3.2 and bsdtar (macOS, where the tests run them); on the
  runner they behave as before.

## 0.1.3

- `init`'s Dockerfile keeps drizzle's driver adapters external in the migrate bundle, so an app that installs one
  database driver only starts `migrate.mjs`.
- On a host without Node, `init`'s `deploy.sh` runs the database steps in a helper image (`softure-deploy-tools:<version>-pg<major>`).
- Each release ships the server files with `.env.prod` in one archive; `deploy.sh` restores files when a release fails before the switch, prints step and result lines, and answers `status` and `maintain` (daily backup retention and image cleanup).
- `backup --exclude-table-data` and `--max-age-days`, and a refused dump without its header.
- `row-counts` reads its tables from `deploy.json` and counts a table the old schema lacks as absent.
- `verify`: method, body and request headers per route, TLS expiry (`verify.tlsMinDays`), `--origin` against a server reachable around the CDN.
- `release-notes` writes a release body section; `release-report` writes the pipeline status and a deployment row.
- `deploy-app.yml` guards the release branch, takes build arguments and app variables, sends a registry token; `deploy-cut-release.yml` and `deploy-report.yml`; `init` writes the release caller.
- `env render` writes the optional compose names the environment sets.
