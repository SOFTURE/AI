# Plan: pwa-share-target-cross-site

## Approach
One phase, tests first in `modules/pwa/tests/share-route.test.ts`: a share whose `Sec-Fetch-Site` is `cross-site` or
`same-site` gets 403 on `GET` and `POST`, signed in or out, with `handle` and `getUser` never called; `none`,
`same-origin` and no header still run. Then one check at the top of both handlers.

## Phases
### Phase 1: refuse a share from another site
- Tests first: the cases above (also: a signed-out cross-site share is not redirected to sign-in; the POST body is
  not read).
- `share-target-route.ts`: `isFromAnotherSite(request)` read before anything else in `GET` and `POST`.
- README §4 Share target (answers and where a share may come from), CHANGELOG `## 0.11.1`, `package.json` version,
  lockfile entry.
- Done when: pwa tests, typecheck, lint (language gate included) pass.

## Progress
- [x] Phase 1: refuse a share from another site (0c74edb; tests first: 6 red, then share-route 27/27, pwa + tests/repo green, typecheck, eslint, language gate)
