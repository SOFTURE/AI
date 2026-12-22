# Plan: pwa-share-resume-host-cookie

## Approach
One phase, tests first in `modules/pwa/tests/share-route.test.ts`: the prefixed cookie on https, a planted unprefixed
cookie with a matching key refused on https, the cookie cleared only by its own resume. Then the route.

## Phases
### Phase 1: the host-only resume cookie
- Tests first (the cases above).
- `share-target-route.ts`: `getResumeCookie` and `isOwnResume` by protocol; the clear only after `isOwnResume`.
- README §4, CHANGELOG `## 0.11.3`, versions, lockfile.
- Done when: pwa tests, typecheck, lint pass.

## Progress
- [x] Phase 1: the host-only resume cookie (46a8195; tests first: 3 red, then share-route 36/36, pwa 494/494, typecheck, eslint, language gate)
