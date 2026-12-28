---
change_id: theme-notion-named-entry-exports
title: "theme-notion: the entry names every export, so a Server Component's import no longer loads every client component (issue #2123)"
status: archived
roadmap_item: null
issue: 2123
branch: claude/project-thread-3jq1fr
created: 2026-12-26
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The entry of `@softure-ai/theme-notion` re-exports its 38 `ui` modules with `export *`. A Server Component that imports
anything from the package makes the bundler (Next 16, Turbopack) register all 26 `"use client"` modules among them as
client references of the page, so every page downloads them. Name every export in the entry, with the same public
names, and guard it with a test. Closes #2123.

## Context
- Issue #2123 (`bug`, `pkg: theme-notion`), on theme-notion 0.68.1. An adopting app measured 311.8 KB to 269.6 KB of
  gzipped script on its lightest screen with only the installed entry rewritten.
- The compositions under `src/notion/` are already re-exported by name and are loaded only where used.

## Constraints
- The public names stay exactly the same (values and types). No subpath entries, no visual change.

## Notes
- Framing: skipped. The issue names the cause, the measured effect and the fix.
