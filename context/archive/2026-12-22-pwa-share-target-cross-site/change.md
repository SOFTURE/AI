---
change_id: pwa-share-target-cross-site
title: "pwa: the share target's route refuses a share started by another site"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-5yrwml
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The share target's route (`createShareTargetRoute`) runs the app's `handle` for any request that reaches it, whoever
started it. A share is a state change made under the signed-in user, so only the system share sheet and the app's own
pages (the sign-in page resuming a share) may start one. Review finding QR-a4d5de62 (#1876, modules/pwa).

## Context
- `modules/pwa/src/next/share-target-route.ts`: `GET` (text share, sign-in resume) and `POST` (multipart, files).
- Browsers mark where a request came from in `Sec-Fetch-Site`: `none` for a navigation the browser starts itself (the
  share sheet opening the installed app, a typed address), `same-origin` for the app's own pages, `same-site` and
  `cross-site` for other sites. Non-browser clients and old browsers send no such header (and no session cookie of
  the user).
- `shareToApp` (`@softure-ai/testing/playwright`) shares with `page.goto` (`none`) and `page.request.post` (no header).

## Scope
- `GET` and `POST` answer 403 for a request whose `Sec-Fetch-Site` is `cross-site` or `same-site`, before reading the
  user, the fields or the body; `handle` and `getUser` never run and no sign-in redirect keeps the share.
- `none`, `same-origin` and a missing header work as before.
- README (answers, a note on where a share may come from), CHANGELOG 0.11.1, version.
- Out of scope: a confirm step inside the route (an app that wants one can answer a confirm page from `handle`).

## Decisions (auto)
- Refuse `same-site` too: a sibling subdomain is another app and is not the share sheet.
- Allow a missing header: it carries no browser cookie of the user from another site, and refusing it would break
  non-browser clients and the test helper's POST.
- 403 with no body, `cache-control: no-store`, like the route's other refusals; no option to turn it off.
- Patch release 0.11.1: a fix of existing behaviour, so apps on `^0.11.0` receive it; no type changes.

## Notes
- research skipped: the finding names the file, the lines and the fix; the route is one file with its own tests.
- frame skipped: the problem is a missing request origin check, not a product question.
