---
change_id: pwa-share-resume-after-provider-sign-in
title: "pwa: a signed-out share resumes after a sign-in through another site"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-5yrwml
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
0.11.1 (`pwa-share-target-cross-site`) refuses a share another site started. A signed-out share goes to the sign-in
page and resumes on the route's `GET`; when the sign-in passes through an OpenID Connect provider, the final redirect
back arrives with `Sec-Fetch-Site: cross-site` and is refused, so the documented resume breaks. Review round 2 of
#1876 (modules/pwa).

## Context
- `modules/pwa/src/next/share-target-route.ts`: `getUserOrRedirect` builds the resume path; `GET` resumes.
- `modules/auth/src/next/oidc-route.ts` answers the provider's callback with a 303 to `next`; a redirect chain that
  passed another site is `cross-site` for the browser.

## Scope
- The sign-in redirect carries a one-off resume key in the resume path and sets a cookie with the same key on the
  action's path; a cross-site `GET` whose key matches the cookie runs, once, and clears the cookie.
- Every other cross-site or same-site share keeps its 403; a cross-site `POST` always gets 403.
- The route refuses a share field named like the resume key. README, CHANGELOG 0.11.2, version.

## Decisions (auto)
- A key bound to a cookie instead of a confirm page: the resume keeps working with no new option, no page and no copy
  in the app; another site cannot know the key, and it cannot plant the cookie, because the route sets it only for a
  share that did not come from another site. The reviewer's confirm step reaches the same guarantee with more parts.
- Cookie `SameSite=Lax` (sent on the provider's top-level redirect back), `HttpOnly`, `Path=<action>`, 15 minutes,
  `Secure` on https. One cookie per browser: only the latest signed-out share resumes cross-site.
- Patch 0.11.2: a fix of 0.11.1; no type changes.

## Notes
- research skipped: the regression is in the route changed by the previous change, whose record covers it.
- frame skipped: the documented behaviour is the target.
