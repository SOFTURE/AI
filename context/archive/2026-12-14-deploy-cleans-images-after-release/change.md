---
change_id: deploy-cleans-images-after-release
title: "deploy: a release removes this app's old image tags and stale build cache once it is live"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: claude/deploy-cleans-images-after-release
created: 2026-12-14
updated: 2026-12-14
---

## Intent

An adopting app with heavy images (a worker with ffmpeg and Chromium, about 2 GB per tag) fills its host between two
nightly `maintain` runs: every release pulls a new tag, and the old tags go only at 03:17 the next night. Its operator
removed old tags by hand before each release (twice, at 97 % disk). The release itself should free the space: once the
new tag is live, `deploy.sh deploy` removes this app's image tags without a kept release folder (`releases.keep`; the
live tag and the rollback target always stay), the old tools images, dangling images and the build cache past
`CLEANUP_MAX_AGE`, exactly as `cleanup --commit` does, so with `releases.keep: 2` the host keeps two tags per image.

## Context

- `tools/deploy/templates/docker/server/deploy.sh.tmpl`: `clean_up` (issue #1171) runs in `maintain` and `cleanup`;
  a deploy only prunes release folders at its `settings` step.
- `cleanup` without `--commit` already lists what would go (the dry run the operator runs first).
- Found by an adopting app's Grafana review (disk 96.6 % peak; images 9.0 GB, build cache 1.0 GB).

## Constraints

- Never touch another compose project's images, containers or volumes (only this app's repositories are listed).
- The live tag and the rollback target (the previous tag) always stay; a test pins that exactly two tags stay with
  `releases.keep: 2`.
- Runs only after the stack is healthy and the post-up hooks passed; a failure fails the release with "<tag> is live"
  and rolls nothing back, like the cron step.
- bash 3.2 and BSD/GNU-neutral flags (AGENTS.md).

## Done

- `deploy.sh deploy` runs the cleanup's image steps (`images`, `tools-images`, `dangling`, `build-cache`) with
  `releases.keep` once the release is live (after the `post-up` hooks), then `disk-after`; the live tag and the
  rollback target stay, only this app's repositories are listed. README, CHANGELOG; version 0.7.17.

## Notes

- Archived 2026-12-14: ships in `@softure-ai/deploy` 0.7.17.

- research kept short: the code path is one template and its fake-docker tests.
