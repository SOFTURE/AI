---
change_id: crawler-browser-address-guard
title: "crawler: the Playwright fetcher reaches public addresses only (security review 2026-12-26, QR-fef36d62)"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-hqd5dp
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent

The crawler's Playwright fetcher (`@softure-ai/crawler/browser`) gets the same outbound guard as its HTTP fetcher:
the page URL, every redirect, every subresource and every WebSocket of a browser fetch reach only public addresses on
allowed ports. A robots.txt read that the guard refuses is a refusal, not "allow all". Source: the warning
QR-fef36d62 of the security quality review merged in PR #2078.

## Scope

- `modules/crawler/src/browser/` (`index.ts`, new `guarded-proxy.ts`).
- `modules/crawler/src/server/http-fetcher.ts` (robots loader).
- `modules/crawler/tests/browser.test.ts`, `units.test.ts`.
- `modules/crawler/README.md`, `CHANGELOG.md`, the version bump at release.

## Constraints

- The browser keeps its own network stack (TLS, HTTP/2, cookies of the persistent profile): no request is replayed
  from Node.
- Existing options keep working; new options are optional with safe defaults (ports 80 and 443).
- Tests reach fixture servers on loopback only through an explicit seam, as the HTTP fetcher's tests do.

## Notes

- Frame: skipped. The review names the attack path and the fix.

## Done

- The Playwright fetcher sends every browser connection through a local guarded proxy that allows only public
  addresses on allowed ports; a refused robots.txt read is a refusal. Released with the next `@softure-ai/crawler`.
