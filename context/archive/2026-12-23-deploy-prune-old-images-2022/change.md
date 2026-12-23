---
change_id: deploy-prune-old-images-2022
title: "deploy: a healthy release keeps only the live and the previous image of the app, and prunes its own helper-image build cache (issue #2022)"
status: archived
roadmap_item: null
issue: 2022
branch: claude/project-thread-j55fmv
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
Deploys stop filling the disk of a shared server: once a release is healthy, only the live and the previous image tag
of this app stay, this app's own build cache goes, and the nightly `maintain` does the same as a safety net and says
how much space it reclaimed. Other apps' images stay untouched, and a failed release removes nothing.

## Context
- Issue #2022 (cockpit, enhancement, `pkg: deploy`): a host running several apps kept five tags per app
  (`releases.keep` default 5) and about 1.4 GB of build cache; the disk reached 97%.
- Since #1171 a release already removes this app's tags without a kept release folder once it is live, and `maintain`
  runs the same cleanup daily; since #1852 the helper image is per app.

## Scope
- In: image retention after a healthy deploy, in `maintain` and in `cleanup` is the live tag and the previous tag (the
  rollback target), independent of `releases.keep`, which keeps bounding the release folders; the helper image build
  is marked with the app's name and its unused build cache is pruned by that mark; a summary step `images-prune` with
  the reclaimed space; tests (several apps on one host, rollback without a pull, failed deploy removes nothing); README,
  CHANGELOG, e2e app, the deploy.json schema's reserved step names; release of `@softure-ai/deploy`.
- Out: apps' own releases; running the pruning on a real server; the host-wide `dangling` and `build-cache` (unused
  for 24 h) steps, which stay as they are.

## Notes
- frame skipped: the issue names the problem and the asks.
- Archived 2026-12-23: a healthy release, maintain and cleanup keep only the live and the previous image tag of the
  app, prune this app's marked helper builds and report `images-prune`.

## Done
- `deploy.sh` keeps the live and the previous tag of this app's images (and its worker's) after a healthy release, in
  `maintain` and in `cleanup`; `releases.keep` bounds only the release folders; the helper image build is marked and
  its unused records pruned by that mark; new step `images-prune` with the reclaimed space; a failed release removes
  nothing.
- Released in `@softure-ai/deploy@0.7.27` (version bump in the same pull request).
