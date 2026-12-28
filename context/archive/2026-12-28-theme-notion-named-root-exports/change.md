---
change_id: theme-notion-named-root-exports
title: "theme-notion: the root entry names its exports, so a Server Component loads only the client components it uses (issue #2123)"
status: archived
roadmap_item: null
issue: 2123
branch: claude/project-thread-5z3was
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
`themes/theme-notion/src/index.ts` re-exports 38 `./ui/*` modules with `export *`. When a Next.js Server Component
imports anything from the package root, Turbopack cannot tell which names a star re-export of a `"use client"` module
carries, so it registers every star-exported client module as a client reference and the browser downloads all of
them (an adopting app measured -42 KB gzip on its lightest screen with named re-exports). Re-export every `./ui/*`
module by name, keep the public names exactly the same, and guard it with tests. Closes #2123.

## Context
- Issue #2123 (`bug`, `pkg: theme-notion`), on theme-notion 0.68.1, Next.js 16.4.5 with Turbopack.
- The `./notion/*` compositions are already re-exported by name and do not have the problem.

## Constraints
- Same public names (values and types); no subpath entries; other themes and `@softure-ai/ui` out of scope.
- No visual change.

## Notes
- Framing: skipped. The issue names the cause, the measured effect, the fix and the guard tests.
