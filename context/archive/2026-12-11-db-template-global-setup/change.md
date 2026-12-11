---
change_id: db-template-global-setup
title: "db: the global setup builds the test templates before any worker starts (#1756)"
status: archived
archived_at: 2026-12-11
roadmap_item: null
issue: 1756
branch: claude/project-thread-mq34a8
created: 2026-12-11
updated: 2026-12-11
---

## Intent

`@softure-ai/db/testing/global-setup` gives the run a template folder only; the template itself is built lazily by
`createTestDatabase` in the first test files, which start together, all miss the stored template and migrate it in
parallel inside a hook. On a busy machine that first hook runs past Vitest's 10 s `hookTimeout` (#1756). Let an app
build its templates in the Vitest main process, before any worker starts, so every test file loads them from the
folder.

## Scope

- `foundation/db/src/testing.ts`, `foundation/db/src/testing/global-setup.ts`: a `createTemplateSetup(modules,
  options?)` export returning a Vitest `globalSetup` function.
- Tests in `foundation/db/tests/testing-template.test.ts`, README "A template per run", CHANGELOG.
- Labels on the issue: `enhancement`, `pkg: db`.

## Notes

- Research and framing: skipped. The issue states the cause with measurements, and reading
  `src/testing.ts` and `src/testing/template-store.ts` confirms it: nothing builds a template before
  `createTestDatabase` runs in a worker. The proposal's first option fits the existing store (templates named by a
  content hash), so no framing question is open.

## Decisions (auto)

- Take the issue's first option: `createTemplateSetup(modules, options?)` exported from `@softure-ai/db/testing`
  (options: `app`, `templateKey`, `extensions`, as `createTestDatabase` takes them). It is a factory, so an app writes
  a one-line setup file; several module sets get several setup entries, each reusing the folder the first one made.
- The folder handling of the existing `global-setup` entry moves into a shared function; the entry keeps its
  behaviour and stays for apps that only want the folder.
- A set that cannot be named across processes (a custom app hook without `templateKey`) fails the setup with a
  message saying to add `templateKey`, instead of silently building nothing for the workers.
- A failed migration fails the setup and removes the folder it created; the error is the same one
  `createTestDatabase` throws.
- Minor bump is safe only if no dependent package pins `~` or an exact `0.1.x`; decided at release time.

## Done

- `createTemplateSetup(modules, options?)` in `@softure-ai/db/testing` returns a Vitest `globalSetup` function that
  builds and stores the module set's template in the main process before any worker starts; the existing
  `global-setup` entry shares its folder logic (`prepareTemplateDir`). README and CHANGELOG (Unreleased) updated.
  Closes #1756. Released with the next `@softure-ai/db` version.
