---
change_id: pwa-share-resume-host-cookie
title: "pwa: the share resume cookie cannot be set by a sibling subdomain"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-5yrwml
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
0.11.2 (`pwa-share-resume-after-provider-sign-in`) lets a share from another site through when its resume key matches
the `softure-pwa-share` cookie. A sibling subdomain can set a cookie for the parent domain, so it could supply both the
key and a matching cookie. Review round 3 of #1876 (modules/pwa).

## Context
- `modules/pwa/src/next/share-target-route.ts`: `getResumeCookie`, `isOwnResume`, the cookie cleared on every resume.
- A `__Host-` cookie must be `Secure`, `Path=/` and without `Domain`; browsers refuse one set by another host.

## Scope
- On https the cookie is `__Host-softure-pwa-share` with `Path=/` and `Secure`, and only that name is read; plain http
  keeps the unprefixed cookie on the action's path.
- The cookie is cleared only when the resume used its key (another tab's pending share keeps its cookie).
- README, CHANGELOG 0.11.3, version.

## Decisions (auto)
- The `__Host-` prefix rather than an HMAC of the key: no server secret for every app to configure, and the browser
  enforces it. The key stays unbound to the share fields: it is random and reaches only the browser that shared.
- Plain http keeps the unprefixed name: `localhost` development only, where no sibling subdomain exists.

## Notes
- research skipped: a follow-up of the previous change in the same function.
- frame skipped: the reviewer named the gap and the fix.
