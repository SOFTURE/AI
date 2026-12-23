# Plan review: deploy-backup-pinned-cli-1971

## Findings
- F1 (Warning) A bundle test that needs `dist/` must not depend on a build the test shards skip. Decision: the bundle
  test builds the bin itself into a temporary folder through `bundle-cli.mjs`'s exported function, from the package
  sources' `dist` only when present; otherwise it bundles `src/cli/main.ts` (esbuild reads TypeScript).
- F2 (Warning) Overwriting `dist/cli/main.js` leaves `main.js.map` pointing at the unbundled source; `checkPackedFiles`
  only checks maps that exist, so removing it is enough. Decision: remove it, as planned.
- F3 (Suggestion) The e2e server's `npx` stub must accept the new flag. Decision: check `tools/deploy/e2e/server/bin/npx`
  in phase 2 and run `e2e-scripts.test.ts`.

## Verdict
Approved with F1 applied to phase 1.
