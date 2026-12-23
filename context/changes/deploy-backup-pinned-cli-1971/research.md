# Research: deploy-backup-pinned-cli-1971

## Findings
- Call sites (master 139e89f): `.github/actions/deploy/action.yml` (env render via `spawnSync("npx", …)`, verify,
  the server step), `.github/actions/deploy-cloudflare/action.yml` (verify; defaults `npx opennextjs-cloudflare build`,
  `npx --yes tsx scripts/migrate.ts`, `npx wrangler`), `.github/actions/backup-cloudflare/action.yml`,
  `.github/workflows/deploy-integration.yml`, `deploy-report.yml`, the init templates
  (`cloudflare/.github/workflows/backup-verify.yml.tmpl`, `docker/server/deploy.sh.tmpl` with `deploy_cli`,
  `backup_cli`, `deploy_cli_stdin` and the helper image's `npm install --global`, `Dockerfile.tmpl`, `checks.yml.tmpl`),
  `modules/backup/examples/backup-verify.yml`, and the `static-command` default of `deploy-release-checks.yml`.
- Proposal 1 (publish `npm-shrinkwrap.json`) does not hold: npm 12 (July 2026) neither packs nor reads a dependency's
  shrinkwrap, and checked here, npm 10 does not apply it to a tarball spec either (`_hasShrinkwrap` comes only from the
  registry document). Which tree runs would depend on the npm version of the runner or host.
- A bundle of the bin works: esbuild of `dist/cli/main.js` with every dependency inlined runs from a folder with no
  `node_modules` (deploy 1.2 MB, backup 1.35 MB); `help`, `row-counts` (pg loads, connection refused) checked. The only
  external imports are Node built-ins plus the optional drivers `pg-native` and `@electric-sql/pglite`, which production
  (`postgres://`) never loads. CommonJS dependencies need a `require` from `createRequire` in the banner. Paths taken
  from `import.meta.url` in the CLI's code are at `dist/<dir>/` depth, the same as `dist/cli/main.js`, so they resolve
  the same (`templates/`, `package.json`).
- With the bin bundled, the dependencies npx still installs are never loaded; `--ignore-scripts` keeps their install
  scripts from running. npx accepts it (`npx --yes --ignore-scripts --package=@softure-ai/deploy@0.7.25 softure-deploy
  help` checked). Older CLI versions keep working with the flag (none of their dependencies has an install script).
- Proposal 2 (run the app's installed CLI): the deploy job deliberately runs outside the app's tree, so no `.npmrc` of
  the app steers npx (comments in `deploy/action.yml`, `deploy-app.yml`); not taken.
- Proposal 4 (prefer the helper image on the server): the bundle gives the host path the same exactness; not needed.

## Options
1. Bundle the bins, `--ignore-scripts` everywhere, `--no-install` for the app's own tools, guard test (recommended).
2. Fetch the tarball with `npm pack` and run the bundle without any install: no dependency download at all, but every
  call site (reusable workflows without the action's files, `deploy.sh`) needs a fetch-and-extract helper.
