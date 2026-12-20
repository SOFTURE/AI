---
change_id: deploy-tools-images-per-app
title: "deploy: the nightly cleanup removes only this app's tools images (issue #1852)"
status: archived
roadmap_item: null
issue: 1852
branch: claude/project-thread-jjvgrq
created: 2026-12-20
updated: 2026-12-20
archived_at: 2026-12-20
---

## Intent
Apps that share a host never remove each other's helper (tools) image: each app's `deploy.sh` builds and cleans up its
own image repository, and a tools call that finds its image gone builds it and tries once more instead of failing.

## Context
- Issue #1852 (cockpit, owner's word): on a host with several apps on this package, the nightly `maintain` runs of all
  apps start in the same minute. One app's `tools-images` step removed every `softure-deploy-tools:*` tag but its own;
  15 ms later another app's `offsite-backup` ran `docker run softure-deploy-tools:<its version>`, the image was gone,
  a pull cannot find a local-only image, `docker run` exited 125 and that night had no off-site copy.
- `deploy.sh` (template `tools/deploy/templates/docker/server/deploy.sh.tmpl`): `TOOLS_IMAGE` is
  `softure-deploy-tools:<cli>[-pg<major>]`, `TOOLS_REPOSITORY=softure-deploy-tools` is shared by every app, and
  `run_in_tools` builds a missing image only before `docker run`, so a removal in between fails the call.

## Scope
- In: a per-app tools repository `softure-deploy-tools-<name>`; `tools-images` lists and removes only it; `run_in_tools`
  rebuilds a missing image and retries once when `docker run` exits 125; tests for both; README; CHANGELOG with the
  migration note; e2e app files; release.
- Out: removing the legacy shared `softure-deploy-tools:*` tags automatically (no app can tell whose they are);
  the flock between apps (each app keeps its own lock); the cron minute.

## Notes
- frame skipped: the issue names the failure, its cause and the wanted shape.

## Done
- `deploy.sh` builds its helper image as `softure-deploy-tools-<name>:<cli>[-pg<major>]`; `tools-images` lists and
  removes only that repository, never another app's or the shared legacy name.
- A tools call whose `docker run` exits 125 builds the image if missing and runs once more (not for `--stdin` calls).
- Released as `@softure-ai/deploy` 0.7.18 (CHANGELOG with the migration note, refreshed image pins).
