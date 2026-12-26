---
change_id: marketing-kit-og-info-entry
title: "marketing-kit: an /og/info entry that reads photos and fonts without loading satori (issue #2110)"
status: archived
roadmap_item: null
issue: 2110
branch: claude/project-thread-hou6ek
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
An app's web server that only reads (a photo's size and orientation, a font file's facts and missing characters,
the cover's limits and caption geometry) imports `@softure-ai/marketing-kit/og/info`, which loads neither `satori`
nor `@resvg/resvg-js`. `/og` keeps exporting everything. Closes #2110.

## Context
- Issue #2110 (`enhancement`, `pkg: marketing-kit`): satori 0.67.1's module is 3.7 MB of text (yoga WebAssembly as
  base64, twice); a bundled Next.js server emits it once per bundle, measured 27.6 MB of a 161 MB heap for helpers
  that never lay anything out.
- Related: #2099 (PR #2103, marketing-kit 0.83.2).

## Constraints
- No breaking change: every `/og` export keeps its name and value.
- No new runtime dependency; patch release (0.83.3), like 0.83.2.

## Notes
- `frame` skipped: the problem, its measurement and the proposal are in the issue.

## Roadmap handoff
- **Status:** done
- **Done:** marketing-kit 0.83.3: `@softure-ai/marketing-kit/og/info` reads photos, font files and the cover's
  geometry without loading satori or resvg (issue #2110).
