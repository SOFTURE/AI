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
- D4 Follow two updates in the tests, not in shipped code: lefthook 2.3 indents what a job prints (the config preset
  test now allows leading spaces before its marker lines); web-bot-auth 0.3 no longer reports `type: "directory"` for
  a plain Signature-Agent entry and refuses an `http:` agent. The deploy test that signs as the local test server's
  `http:` origin now verifies with `http-message-sig` (the RFC 9421 library web-bot-auth builds on, added as a deploy
  devDependency) and reads the signed agent from the header. Production agents are `https:` origins, so the signer is
  unchanged.

## Phase 1 (test-after)

- Files: `package-lock.json`, the 14 manifests of #1774.
- Done when: `npm ci` succeeds from the lock, one copy of each bumped package sits at the root, and typecheck, lint
  (with the language gate), the full test suite and build pass.

## Progress

#### Automated
- [x] Phase 1: lock rebuilt; gates green. — 111c6f4 (verified by agent: `npm ci` exit 0; one root copy of each bumped
  package and the nested `@typescript/native` 7.1.0-dev tree back; typecheck, lint with the language gate and build
  exit 0; full suite 16050 passed, 7 failed in 4 files, all fixed and the 4 files re-run: 61 passed)
