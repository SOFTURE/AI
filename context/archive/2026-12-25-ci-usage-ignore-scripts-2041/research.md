# Research: ci-usage-ignore-scripts-2041

## Findings
- `.github/workflows/ci-usage.yml` (master 813e171), step "Install the CLI": `npm install --no-audit --no-fund
  --save-exact "@softure-ai/ci-usage@$CLI_VERSION"` in a scratch folder under `runner.temp`. The job has
  `actions: read, issues: write`; "Report" and "Publish the issue" then run `node_modules/.bin/softure-ci-usage`.
- The package's only dependency is `zod` (`^4.6.7`); the bin `./dist/cli/main.js` is plain `tsc` output that imports
  zod from the resolved tree. Its source `src/cli/main.ts` reads no file relative to `import.meta.url`, so a bundle
  behaves the same.
- `scripts/bundle-cli.mjs` (#1971) bundles every `bin` of the manifest in the current folder from `src/<path>.ts`,
  fails on any non-built-in import, and removes the stale map. deploy and backup call it from `build`; the root
  devDependencies provide esbuild, so ci-usage needs no new dependency. `tests/repo/bundle-cli.test.ts` bundles each
  listed CLI into a temporary folder and runs it without `node_modules`.
- The ci-usage CLI has no `help` command: no arguments prints `No command given.` and the usage on stderr, exit 1.
- `npm install` in workflows (excluding `npm ci`): `ci-usage.yml` report (`issues: write`), `release.yml` publish job
  `npm install -g npm@11` (`id-token: write`, which can publish), `quality-review.yml` review job (`contents: read`).
  `findUnpinnedNpx` (deploy testing) checks `npx` only, so a new check for `npm install` is needed.

## Options
1. `--ignore-scripts` + bundled bin + a repository guard over every workflow job that can write (recommended).
2. Only `--ignore-scripts`: install scripts stop, but the zod range is still resolved and loaded at run time.
