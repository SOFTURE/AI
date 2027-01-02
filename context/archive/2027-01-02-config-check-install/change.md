---
change_id: config-check-install
title: "config: softure-check-install finds optional platform packages that npm ci silently left out"
status: archived
roadmap_item: null
issue: null
branch: claude/config-check-install
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
In an adopting app's CI, `npm ci` once reported `added 726 packages` instead of 727 and left out
`@esbuild/linux-x64`, which the lockfile lists; a test shard then failed with "The package "@esbuild/linux-x64" could
not be found". npm treats a failed fetch or extract of an optional dependency as non-fatal and logs it only at the
`verbose` level, so the install exits 0 with the package missing. After this change `@softure-ai/config` ships a bin,
`softure-check-install`, that reads `package-lock.json` and exits 1 naming every optional package the lockfile
resolves for the current platform (os, cpu, libc) whose dependent is installed but which is missing or at another
version on disk. An app runs it right after `npm ci` and re-installs once when it fails.

## Context
- npm 10 `@npmcli/arborist/lib/arborist/reify.js`: an optional node's failure is caught and the node and its
  optional set are trashed with `log.verbose('reify', 'failed optional dependency', path)`.
- The failed job had a cold npm cache (`npm cache is not found`): every tarball came from the registry, so one
  transient fetch error is enough. The re-run with the cache restored installed 727.
- The package already hosts CI bins (`softure-context-only-push`, `softure-merge-push-scope`).

## Constraints
- No new dependency; Node built-ins only.
- Works with `--omit=dev` / `--omit=optional`: a package whose dependents are all absent is not required.
- Minor release (0.4.0): a new bin.

## Notes
- `frame` skipped: the adopting app's job logs show the cause (726 vs 727 packages, cold cache) and npm's source
  shows why the install still exits 0.

## Done
- `softure-check-install` exits 1 naming each optional platform package the lockfile resolves for this machine that the
  install left out, 0 otherwise. Release: `@softure-ai/config` 0.4.0 (minor, a new bin) after the merge.
