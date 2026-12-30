# Plan: example-minimatch-11-0-25

## Approach
One phase: raise the example app's `minimatch` override floor to `^11.0.25` and re-resolve its lockfile with
`npm install --package-lock-only --ignore-scripts`; verify and gate.

## Decisions (auto)
- D1 Raise the override floor too, not only the lockfile: the brief names the lockfile, but a floor of `^11.0.10`
  would let a later re-resolve pick a vulnerable version again. The example app is not published, so this moves no
  published range.
- D2 Accept the two minimatch dependencies the re-resolve moves (`@isaacs/nonrecursive-glob-match` 1.1.14,
  `brace-expansion` 5.1.6): minimatch 11.0.31 asks for them.
- D3 The pull request says `Refs #2154`, not `Closes`: the security-alerts workflow closes the issue when the alert
  is fixed (precedent PR #1994).
- D4 No release: the example app is not published.

## Phase 1: move minimatch (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile resolves `minimatch` only at 11.0.25 or newer; a second `npm install --package-lock-only`
  leaves it unchanged; `npm audit --package-lock-only` in the app no longer lists `minimatch`; typecheck, lint and the
  repository tests pass; CI's example-app jobs are green on the pull request.

## Progress
- [ ] Phase 1
