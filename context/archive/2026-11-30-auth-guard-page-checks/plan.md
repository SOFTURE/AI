# Plan: auth-guard-page-checks

## Approach
- `createAuthGuard`'s doc comment and the file comment: the guard is not an access check; it checks only that a
  session cookie is present, any value passes; a `requireUser()` in a layout does not protect the pages under it
  (Next can render a page without its layout); every page, route handler and server action checks for itself;
  `findUncheckedPages` lists the pages that do not.
- `findUncheckedPages({ appDir, protect?, checks?, checkedComponents? })` in `src/testing/unchecked-pages.ts`:
  walks `appDir` for `page.{tsx,ts,jsx,js}`, maps each to its route (route groups `(x)`, parallel slots `@x` and
  private folders `_x` dropped from the path, private folders skipped like Next does), keeps the ones under `protect`
  (default `["/"]`, whole-segment prefixes, lowercased, like the guard), strips comments and returns the pages whose
  source neither calls one of `checks` (default `requireUser`, `requireRole`) nor names one of `checkedComponents`.
  Result: `{ file, route }[]` sorted by file, `file` relative to `appDir` with `/` separators. A missing `appDir` or a
  `protect` entry without a leading `/` throws.
- README: the route guard paragraph and a "Checking every page" block with the test; limitations line extended;
  CHANGELOG `Unreleased`.
- `tests/repo/example-pages-check.test.ts`: the example app's `/account` pages all check (with the three module pages
  named in `checkedComponents`).

## Phases
### Phase 1: findUncheckedPages (TDD)
- Tests first in `modules/auth/tests/unchecked-pages.test.ts` on temporary app folders: a page without a check is
  listed with its route; a page calling `requireUser(`/`requireRole(` is not; a call only in a comment is listed; a
  layout's check does not cover its page; route groups and parallel slots are dropped from the route; private folders
  are skipped; `protect` narrows (whole segments: `/accounting` is not under `/account`); custom `checks` and
  `checkedComponents`; an empty app returns `[]`; a missing directory and a bad prefix throw.
- Code, export from `src/testing/index.ts`.
- Done when: `npx vitest run modules/auth/tests/unchecked-pages.test.ts` passes.

### Phase 2: docs and the example's check
- Doc comments, README, CHANGELOG; `tests/repo/example-pages-check.test.ts`.
- Done when: typecheck, lint (with the language gate), the auth tests and the new repository test pass, build passes.

## Decisions (auto)
- No session-validating guard mode: it would put a database or HTTP round trip into every proxied request and still
  leave the pages outside `protect`; the fix that closes the hole is a check in every page, which the helper enforces.
- A text heuristic rather than a TypeScript AST: the testing entry must not depend on `typescript`, and a test helper
  that errs toward listing a page (a check hidden in a helper must be named) is safe.
- Released as a patch: a new test helper and docs, no runtime change.

## Progress
- [x] Phase 1: findUncheckedPages (TDD) (602d940; `npx vitest run modules/auth/tests/unchecked-pages.test.ts`: 10 failed before the code, 10 passed after)
- [x] Phase 2: docs and the example's check (aac51a9; `npm run typecheck` 0, ESLint on `modules/auth` and the new test with zero warnings, `npm run lint:language` clean, `npx vitest run modules/auth` plus the repository tests `example-pages-check`, `links`, `readme-layout`, `packages`: 47 files, 897 passed, 80 skipped; `npm run build` 0)
