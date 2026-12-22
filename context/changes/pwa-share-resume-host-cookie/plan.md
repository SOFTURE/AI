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
- [ ] Phase 1: the host-only resume cookie
