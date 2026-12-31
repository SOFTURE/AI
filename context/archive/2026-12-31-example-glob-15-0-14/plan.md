# Plan: example-glob-15-0-14

## Approach
One phase: raise the example app's `glob` override floor to `^15.0.14` and re-resolve its lockfile with
`npm install --package-lock-only --ignore-scripts`; verify the Cloudflare build that uses glob, and gate.

## Decisions (auto)
- D1 Override across the consumer's major (`@opennextjs/cloudflare` asks `^14.0.6`): no 14.x release fixes alert
  #77, and the consumer's glob calls exist unchanged in 15 (research). The example app is not published.
- D2 Accept what the re-resolve moves: `path-scurry` 3.0.0 -> 4.1.8 and the removal of `lru-cache` and `minipass`,
  which only path-scurry 3 needed.
- D3 The pull request says `Refs #2163` (and the three sibling issues), not `Closes`: the security-alerts workflow
  closes each issue when its alert is fixed (precedent PR #2156).
- D4 No release: the example app is not published.

## Phase 1: move glob (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile resolves `glob` only at 15.0.14 or newer; a second `npm install --package-lock-only` leaves
  it unchanged; `npm audit --package-lock-only` in the app no longer lists `glob`; `npm run build:cloudflare` in the
  app exits 0 (it runs the glob calls of `@opennextjs/cloudflare`); typecheck, lint and build pass; CI's example-app
  jobs are green on the pull request.

## Progress
- [x] Phase 1 (77bc3c3): `examples/next-app/package.json` override `glob` raised to `^15.0.14`; `npm install
  --package-lock-only --ignore-scripts` moved `glob` 14.0.6 -> 15.0.20 and `path-scurry` 3.0.0 -> 4.1.8 and dropped
  `lru-cache` and `minipass`, nothing else; a second run leaves the lockfile unchanged; `npm audit --package-lock-only`
  in the app lists only `ws` (issue #2164, its own change); after the root `npm run build`, `npm ci` and
  `npm run build:cloudflare` in the app exit 0 ("OpenNext build complete"); `npm run typecheck`, `npm run lint` and
  `vitest run tests/repo` pass (`deploy-workflows` after installing the container's missing `openssh-client`; lint run
  without the app's local `node_modules`, which CI's lint job does not install).
