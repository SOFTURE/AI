---
change_id: db-request-scope-external-2083
title: "db: a request scope that works when @softure-ai/db is a server external package (issue #2083)"
status: archived
roadmap_item: null
issue: 2083
branch: claude/project-thread-k2q23y
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
On the VPS build (`withDatabaseBuild(config, { host: "vps" })`, `@softure-ai/db` external) an app can still keep one
store per server render, and a scope that cannot work says so instead of answering `null` in silence. Closes #2083.

## Context
- Issue #2083 (`bug`, `pkg: db`), on db 0.1.21 with Next 16 and React 19.2. Follows #2049 (db 0.1.20).
- `src/request-scope.ts` imports `cache` from `react`. Node loads an external package outside the React Server
  Components layer, so it gets React's client build, whose `cache` memoizes nothing: `findRequestScope()` is always
  `null` there.

## Constraints
- No new package (that is the owner's call); patch release (16 workspace packages depend on `^0.1.15`).
- `findRequestScope()` keeps its contract where the package is bundled (Cloudflare, an app that bundles it).
- Outside a render the scope stays `null`.

## Notes
- `frame` skipped: the issue measures the cause and proposes the fix.
