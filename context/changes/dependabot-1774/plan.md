# Plan: dependabot-1774

## Approach

One phase on master with #1774's manifests: rebuild `package-lock.json` from master's lock with npm 10 (the version CI
uses), deleting every entry of the bumped packages first so npm hoists one current copy of each and adds back the
nested `@typescript/native` tree. Then run the gates over the whole tree, since the lockfile reaches every package.

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own.
- D2 Rebuild the lock from master's (the dependabot-1692 recipe): delete the bumped packages' entries, run
  `npm install --package-lock-only --ignore-scripts`, then delete workspace-only entries (none were left) and resolve
  again. npm resolved `lucide`/`lucide-react` 1.91.0 and `@fontsource/inter` 5.3.2, inside the new ranges.
- D3 Release after the merge every package whose `dependencies` or `peerDependencies` range moved: testing (peer
  `@playwright/test`), theme-flat-atlas and theme-notion (`lucide-react`, `radix-ui`), marketing-kit (`hyperframes`,
  `playwright`). devDependency-only packages need no release. No code changed in theme-notion, so the NOTION · Design
  System artifact stays as it is.

## Phase 1 (test-after)

- Files: `package-lock.json`, the 14 manifests of #1774.
- Done when: `npm ci` succeeds from the lock, one copy of each bumped package sits at the root, and typecheck, lint
  (with the language gate), the full test suite and build pass.

## Progress

#### Automated
- [ ] Phase 1: lock rebuilt; gates green.
