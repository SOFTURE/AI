---
change_id: blog-proxy-cache-refresh
title: "blog: the refresh route empties the proxy's caches"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-u1w0ak
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Since 0.5.8 the Markdown piece of the proxy remembers a read for 60 s. A text taken down with `--withdraw` then keeps
answering as Markdown for up to 60 s per process, while the README says the withdraw takes it down at once. The
refresh route the command calls should empty the proxy's caches too.

## Context
- `refreshBlogCache` (`src/next/refresh.ts`) expires the pages' data cache tag; the proxy's caches
  (`createBoundedCache`, `src/pages/bounded-cache.ts`) live in the proxy's own bundle.
- The redirect piece had the same 60 s bound for 410, documented as such.

## Scope
- A process-wide registry of the proxy caches on `globalThis` (the proxy and the route are bundled apart) and
  `clearBlogProxyCaches`, called by the refresh route after the secret check.
- The Markdown piece keeps misses apart from texts.
- README (refresh section, the proxy's 60 s line, `--withdraw`), CHANGELOG, patch version.

## Decisions (auto)
- Clear on refresh rather than only documenting the bound: the command already calls the route after a commit.
- Registry on `globalThis` under `Symbol.for`: module state is not shared between the proxy bundle and a route bundle.
- Sharing a pending read between concurrent requests left out: a burst for one slug costs a few reads once per TTL,
  not a read per request.

## Notes
- research skipped: the finding names the files; the code read is the refresh route and the two proxy pieces.
- frame skipped: a documented promise the code no longer keeps.
