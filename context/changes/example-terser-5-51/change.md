---
change_id: example-terser-5-51
title: "Move the example app's terser to 5.51.4 (issue #1613)"
status: open
roadmap_item: null
issue: 1613
branch: claude/project-thread-wzpqjr
created: 2026-12-02
updated: 2026-12-02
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
