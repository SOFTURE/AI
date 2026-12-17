# Plan: entity-resolution-removal

## Approach
Delete the package directory, its README line and its lockfile entries; keep the archived change as history.

## Decisions (auto)
- D1 Close #1799 as not planned (not completed): the shared package is withdrawn, the need moves to the adopting app.
- D2 Keep `context/archive/2026-12-16-entity-resolution-package/`: archives record what happened and stay unchanged.

## Phase 1: removal
- Files: `modules/entity-resolution/**`, `README.md`, `package-lock.json`.
- Done when: `git grep entity-resolution` outside `context/archive/` is empty, `npm ci`, typecheck, lint, build and
  the repository tests pass (the release-tags test counts public packages from the workspaces).

## Progress
- [x] Phase 1: `git grep entity-resolution` outside `context/archive/` empty; `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build` exit 0; `npx vitest run tests/repo` green.
