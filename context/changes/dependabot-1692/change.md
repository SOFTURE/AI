---
change_id: dependabot-1692
title: "deps: land Dependabot #1692 (npm minor/patch group, 28 updates) with a lockfile npm ci accepts"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-p8qawd
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent

Land Dependabot #1692 (npm minor/patch group, 28 updates) on master. Every CI job that installs dependencies fails on
it at `npm ci`, so it becomes a change of its own (AGENTS.md, Dependabot pull requests). Outcome: all 28 updates land
with a lockfile that `npm ci` accepts, the gates pass, and #1692 is superseded once this merges.

## Context

- `npm ci` on #1692 stops with `Missing: @typescript/native@7.1.0-dev.20261202.1 from lock file` (job 146425284016,
  "typecheck + lint + language"); the other 20 red jobs fail at the same install step.
- typescript-eslint declares the optional peer `@typescript/native` (`npm:typescript@>=7.1.0-dev…`). Dependabot's
  lockfile drops its nested entries under typescript-eslint, its parser, type-utils and utils, so `npm ci` finds the
  lock incomplete. Same cause as dependabot-1533.
- Dependabot's lock also keeps the old hoisted `@playwright/test`/`playwright` 1.65.1 and `@electric-sql/pglite`
  0.6.0 at the root and nests the new versions in the workspaces. The pre-push suite then fails: the
  `shown-locators` rule cannot see `@playwright/test`'s types (5 tests), and `foundation/db` sees two pglite types.
- Next 16.5 ships a new default `htmlLimitedBots` list (`[\w-]-Google|Google-[\w-]`), which seo copies word for
  word; satori 0.64 moves glyph edges by a pixel in the four OG snapshots, and the kit's test pins satori 0.63.2.
- hyperframes 0.10.12 pins `undici` 8.13.0 and satori 0.64.3 pins `fflate` 0.7.5: the root `overrides` for both
  (added for the old pins) now force undici 7 under hyperframes, and the kit's README audit table is out of date.

## Constraints

- Keep every update Dependabot proposed. No deploy.

## Notes

- research and frame skipped: the failing step and its cause are read directly from the CI log and match
  dependabot-1533; there is no product question.
- Archived 2026-12-07: the 28 updates of #1692 land with a lockfile `npm ci` accepts and the fixes the new versions
  need; gates green.

## Done

- All 28 updates of Dependabot #1692, with `package-lock.json` rebuilt so `npm ci` accepts it and one current copy of
  each bumped package sits at the root.
- Next 16.5's default `htmlLimitedBots` list followed in `@softure-ai/seo`; satori 0.64.3 pinned in
  `@softure-ai/marketing-kit` with its four OG snapshots re-recorded; the root `fflate` and `undici` overrides and the
  kit's npm-audit table dropped, both pins having been lifted upstream.
- Changed pinned runtime dependencies (`ai` and OpenTelemetry in llm and observability, `hyperframes` and `satori` in
  marketing-kit) and the seo list change go out in a patch release of those four packages.
