# Plan: theme-notion-named-root-exports

## Phase 1: named root exports
Files: `themes/theme-notion/src/index.ts`, `themes/theme-notion/tests/index.test.ts`, `themes/theme-notion/README.md`,
`themes/theme-notion/CHANGELOG.md`, `themes/theme-notion/package.json` (version).

1. Tests first in `tests/index.test.ts`: (a) the entry's source has no export declaration without a named clause
   (`export *`, `export * as` excepted only if ever named); (b) with a TypeScript program over `src/index.ts`, every
   export of every module the entry re-exports from is among the entry's exports, types included. (a) is red before
   the fix.
2. Implement: replace each `export * from "./ui/<name>.js"` with a sorted named list of that module's exports.
3. README: one paragraph on why the root entry names its exports. CHANGELOG entry, patch bump.

## Decisions (auto)
- D1: patch bump 0.68.2: no new or removed public name, only how the entry is written.
- D2: the guard uses the TypeScript checker (not a regex) so type exports and `export { x as y }` are counted right.
- D3: no Design System artifact update: no visual change, and the artifact bundles its own IIFE.

## Done when
theme-notion tests, repository tests, typecheck, lint (incl. language gate), theme-notion build green; the built
`dist/index.js` has no `export *`.

## Risks and rollback
- A name missed in a list would break an app's import: the run-time test and the checker test both catch it.
  Rollback: revert the PR.

## Progress
- [x] Phase 1 (cad94ed): red first (the star test listed the 38 `export *` lines), then green; dropping one name
  from a list turns the checker test and the run-time test red. theme-notion + repository tests 3,060 passed
  (deploy-workflows 319 after installing openssh-client); typecheck, ESLint, language gate clean; theme-kit and
  theme-notion builds green, `dist/index.js` has 0 `export *` lines. Version 0.68.2 in this change.
