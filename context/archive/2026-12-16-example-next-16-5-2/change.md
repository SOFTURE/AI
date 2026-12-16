---
change_id: example-next-16-5-2
title: "fix(example): next 16.5.2 and @opennextjs/cloudflare ^1.21.1, so the deploy init image job resolves again"
status: archived
roadmap_item: null
issue: 1808
branch: claude/project-thread-49i8qy
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent

The `deploy init image` job of `e2e.yml` writes a fresh lockfile for the staged example app, so its ranges resolve to
the newest versions. `@opennextjs/cloudflare` 1.21.1 (published 2026-12-16) asks peer `next` `>=16.5.2`, while the
example pins `next` 16.4.5: `npm install --package-lock-only` ends in `ERESOLVE` and the job is red on every pull
request that reaches the deploy area (#1808).

## Notes

- master is red on `tests/repo/release-tags.test.ts` (expects 40 public packages, finds 41: the crawler and drafts
  packages merged side by side, each counting one up from 39), which blocks this branch's pre-push hook. The one-line
  count fix rides this change so the CI fix can land; the coordinator is told.
- No research step beyond research.md's short record; no frame needed (the failure is measured in a CI log).

## Done

- `examples/next-app`: `next` 16.5.2 (the root already asks `^16.5.1`), `@opennextjs/cloudflare` `^1.21.1`; example
  lockfile refreshed (`next` 16.5.2, `@opennextjs/cloudflare` 1.21.1, `@opennextjs/aws` 4.3.1).
- `tests/repo/release-tags.test.ts` counts 41 public packages (master's red unit shard).
- A fresh lockfile of the example (the job's own step) resolves without `ERESOLVE`.
