# Plan: dependabot-1533

## Approach

One phase: start from #1533's commit, regenerate `package-lock.json` with `npm install --package-lock-only` (npm 10,
the version CI uses), check that `npm ci` accepts it, and run the gates.

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own, and #1533 is closed when this
  merges.
- D2 No CHANGELOG entry: the runtime dependency changes are range floors (`lucide-react` ^1.81.0 in theme-notion and
  theme-flat-atlas) and the marketing-kit `hyperframes` pin (0.9.72 to 0.9.102, a patch line of the CLI the render
  shells out to); they ride the next combined release. No published API changes.

## Phase 1 (test-after)

- Files: `package-lock.json` (plus the manifests from #1533's commit).
- Done when: `npm ci` succeeds from the lock, typecheck, lint (with the language gate), the test suite and build pass.

## Progress

#### Automated
- [ ] Phase 1: lockfile regenerated; `npm ci`, typecheck, lint, tests, build green.
