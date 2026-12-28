# Plan: theme-notion-named-entry-exports

## Phase 1: named re-exports
Files: `themes/theme-notion/src/index.ts`, `themes/theme-notion/tests/index.test.ts`,
`themes/theme-notion/CHANGELOG.md`, `themes/theme-notion/README.md`, `themes/theme-notion/package.json` and
`package-lock.json` (version).

1. Test first, in `tests/index.test.ts`: the entry's source holds no export declaration without a named clause (red
   before the fix, 38 hits); every name of the three plain helper files in `src/ui/` is in the entry.
2. Replace each `export * from "./ui/<name>.js"` with a named re-export listing that module's exports.
3. Compare `Object.keys` of the entry before and after: equal.
4. CHANGELOG 0.68.2, README "Imports from Server Components".

## Decisions (auto)
- D1: patch bump 0.68.2 inside the pull request: no API change.
- D2: no subpath entries: named re-exports remove the cost without a second way to import.
- D3: no Design System artifact update: no visual change.
- D4: the other packages' star re-exports stay; they re-export their own index files and no measurement names them.

## Done when
theme-notion tests, repository tests, typecheck, lint (incl. language gate) and the theme-notion build are green; the
entry's names are equal before and after.

## Risks and rollback
- A name dropped from the entry: the existing test over every `ui/*.tsx` file, the new one over the helper files and
  the before/after comparison cover it. Rollback: revert the pull request.

## Progress
- [x] Phase 1 (6e00097): red first (38 star re-exports found by the new test), then green. `Object.keys` of the entry:
  340 names before and after, equal. theme-notion + repository tests: 3,061 passed and `tests/repo/deploy-workflows`
  319 passed (after installing openssh-client); typecheck, ESLint, language gate clean; theme-kit and theme-notion
  build green, the built `dist/index.js` holds no `export *`. Version 0.68.2 in this change.
