# Plan: example-ws-8-23-4

## Approach
One phase: add `overrides.ws: "^8.23.4"` to the example app and re-resolve its lockfile with
`npm install --package-lock-only --ignore-scripts`; verify and gate.

## Decisions (auto)
- D1 One override at `^8.23.4` covers both alerts (#75 fixed in 8.23.4, #73 fixed in 8.23.2).
- D2 Override instead of a `wrangler` bump: the newest `miniflare` still pins a vulnerable `ws`.
- D3 The pull request says `Refs #2164, #2166`, not `Closes`: the security-alerts workflow closes the issues when the
  alerts are fixed (precedent PR #1994, #2156).
- D4 No release: the example app is not published.

## Phase 1: move ws (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile resolves `ws` only at 8.23.4 or newer and no other entry moves; a second
  `npm install --package-lock-only` leaves it unchanged; `npm audit --package-lock-only` in the app no longer lists
  `ws`; typecheck, lint and the repository tests pass; CI's example-app jobs (e2e) are green on the pull request.

## Progress
- [x] Phase 1 (2fab654): `examples/next-app/package.json` gained `overrides.ws: "^8.23.4"`;
  `npm install --package-lock-only --ignore-scripts` moved only `ws` 8.21.0 -> 8.23.4 (one entry, nothing else); a
  second run leaves the lockfile unchanged; `npm audit --package-lock-only` in the app no longer lists `ws` (only
  `glob`, handled by its own change); `npm run typecheck` and `npm run lint` exit 0; `vitest run tests/repo` 45 files
  passed (`deploy-workflows` after installing the container's missing `openssh-client`).
