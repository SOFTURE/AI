---
change_id: example-terser-5-51
title: "Move the example app's terser to 5.51.4 (issue #1613)"
status: archived
roadmap_item: null
issue: 1613
branch: claude/project-thread-wzpqjr
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) resolves `terser` to a version outside the range
of advisory GHSA-6jpm-p5cq-9q44 (fixed in 5.51.3), so Dependabot alert #49 closes and the security-alerts workflow
closes issue #1613.

## Context
Issue #1613 (label `security`), opened by `.github/workflows/security-alerts.yml`. The example app keeps a lockfile of
its own; `terser` 5.46.0 is a dev-only dependency reached through `@opennextjs/cloudflare` -> `@opennextjs/aws` ->
`@node-minify/terser`, which pins `terser` exactly. The root lockfile has no `terser`.

## Constraints
- Only `terser` moves; no other package changes version.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `examples/next-app/package.json`: scoped override `"@node-minify/terser": { "terser": "^5.51.3" }`;
  `examples/next-app/package-lock.json`: `terser` 5.46.0 to 5.51.4, outside GHSA-6jpm-p5cq-9q44.
- Follow-up: drop the override once an `@node-minify/terser` release inside `@opennextjs/aws`'s range pins a fixed
  `terser`.
- No release: the example app is not published.
