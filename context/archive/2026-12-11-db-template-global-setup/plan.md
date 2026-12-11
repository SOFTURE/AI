---
change_id: db-template-global-setup
status: archived
---

# Plan: the global setup builds the test templates

Input: change.md. Complexity: small (one new export over existing helpers).

## Phase 1: createTemplateSetup

Files: `foundation/db/src/testing/global-setup.ts`, `foundation/db/src/testing.ts`,
`foundation/db/tests/testing-template.test.ts`.

- Red first: tests that call `createTemplateSetup([module], { app, templateKey })()` and expect one stored template,
  a later `createTestDatabase` in a fresh module instance that runs no migration (hook counter stays at the setup's
  one run), the folder removed on teardown, a folder the app named kept, a failure for a custom hook without
  `templateKey`, and a failed migration that rejects and leaves no folder behind.
- `global-setup.ts` exports `prepareTemplateDir()` (the current body) and keeps its default export calling it.
- `testing.ts` exports `createTemplateSetup` and `TemplateSetupOptions`: prepares the folder, names the template with
  `computeTemplateName`, builds and stores it unless already stored, tears the folder down on failure.

Evidence: the db test files pass; typecheck, lint (incl. language) and build pass.

## Phase 2: docs

Files: `foundation/db/README.md` ("A template per run"), `foundation/db/CHANGELOG.md` (Unreleased).

Evidence: lint (relative links, language) passes.

## Progress

- [x] Phase 1: createTemplateSetup (4b352aa; red first: 5 new tests failed with `createTemplateSetup is not a function`, then 13 of 13 passed; db suite 267 passed)
- [x] Phase 2: docs (61ba75c; `npm run lint` passed)
- [x] Implementation review (reviews/impl-review.md: approved)
