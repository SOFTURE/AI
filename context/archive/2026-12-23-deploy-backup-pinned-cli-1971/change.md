---
change_id: deploy-backup-pinned-cli-1971
title: "deploy, backup: production jobs and the server run a self-contained CLI and no unpinned npx (issue #1971)"
status: archived
roadmap_item: null
issue: 1971
branch: claude/project-thread-b2ma1y
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
What runs in a production deploy or backup job, and on the server, is exactly the code of the pinned CLI version, built
from this repository's lockfile, and no default command fetches the latest release of a tool.

## Context
- Issue #1971: `npx --yes --package=@softure-ai/deploy@<version>` (and the backup CLI) resolve the CLI's dependency
  ranges afresh on every run, in jobs that hold production secrets and on the production host (`deploy.sh`), and the
  `deploy-cloudflare` defaults (`npx --yes tsx`, `npx wrangler`, `npx opennextjs-cloudflare`) install the latest
  release when the app lacks them.

## Scope
- In: the `softure-deploy` and `softure-backup` bins become self-contained bundles; every `npx` of a CLI in the
  actions, reusable workflows, init templates and the backup example runs with `--ignore-scripts`; the server's helper
  image installs with `--ignore-scripts`; the `deploy-cloudflare` defaults and the template commands run the app's own
  tools with `--no-install`; a guard test over those files; README and CHANGELOG.
- Out: versions and releases (the coordinator releases the batch); the host CLI; this repository's own CI workflows.

## Notes
- frame skipped: the issue names the gap and the options.
- Archived 2026-12-23: the deploy and backup bins are self-contained bundles, and every npx of production jobs, the
  init templates and deploy.sh is pinned with --ignore-scripts or limited to the app's tools with --no-install.

## Done
- `softure-deploy` and `softure-backup` are self-contained bundles; every npx of the CLIs in the actions, workflows,
  templates, examples and `deploy.sh` runs with `--ignore-scripts`, the app's own tools with `--no-install`; guard
  `findUnpinnedNpx` and its repository test.
- Unreleased: `@softure-ai/deploy` and `@softure-ai/backup` ride the next release.
