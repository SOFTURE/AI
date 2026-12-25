---
change_id: ui-guarded-action-redirect
title: "ui: useGuardedActionState lets a Next.js redirect or HTTP fallback through (issue #2069)"
status: archived
roadmap_item: null
issue: 2069
branch: claude/project-thread-2t6vkr
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`useGuardedActionState` (and `guardFormAction`) rethrow the control-flow errors Next.js raises from a server action
(`redirect()`, `permanentRedirect()`, `notFound()`, `forbidden()`, `unauthorized()`) instead of turning them into the
form's rejected state and logging them as a failure. A successful sign-in or registration that ends with a redirect
no longer logs "A form's server action rejected Error: NEXT_REDIRECT" nor flashes the form's error. Closes #2069.

## Context
- Issue #2069 (`bug`, `pkg: ui`), found while working on #2066 in the example app (Next.js 16.5).
- Next's client rejects the action promise with a `NEXT_REDIRECT` error on purpose; `RedirectBoundary` (and the HTTP
  access fallback boundary) handle it. The guard caught it first.

## Constraints
- `ui` keeps no hard dependency on `next` (an optional peer): detect the errors by their `digest`.
- A plain rejection still becomes the rejected state and is reported.
- Patch release (packages peer on `^0.3.x`).

## Notes
- `frame` skipped: the issue states the problem, the cause and the fix.
