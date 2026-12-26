---
change_id: theme-notion-format-file-size-cache
title: "theme-notion: formatFileSize reuses one Intl.NumberFormat per locale and unit (issue #2115)"
status: archived
roadmap_item: null
issue: 2115
branch: claude/project-thread-jjuw69
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`formatFileSize(bytes, locale)` builds a new `Intl.NumberFormat` on every call, about 1.1 ms a call in Chromium (an
adopting app measured 88 ms of a 720 ms screen change for 20 file rows). Keep one formatter per locale and unit and
reuse it, with the same text out. A test counts the constructions so the cache cannot be lost unnoticed. Closes #2115.

## Context
- Issue #2115 (`enhancement`, `pkg: theme-notion`), on theme-notion 0.67.0. The helper lives in the plain module
  `themes/theme-notion/src/notion/format-file-size.ts` since #1005 (server-safe); `Upload` and `Document` call it.

## Constraints
- Same output text, same signature, module stays plain (no `"use client"`). No change of units or rounding.
- No visual change.

## Notes
- Framing: skipped. The issue names the cause, the fix and the guard test.
