# Plan: pwa-share-resume-after-provider-sign-in

## Approach
One phase, tests first in `modules/pwa/tests/share-route.test.ts`: the resume key in `next` and the cookie, a
cross-site resume with the matching cookie runs once and clears it, a missing, foreign or forged key gets 403, a
cross-site share sets no cookie, a cross-site `POST` stays refused, the reserved field name. Then the route.

## Phases
### Phase 1: the resume key
- Tests first (the cases above; the existing `next` expectations take the key).
- `share-target-route.ts`: `getResumePath` adds the key, `getUserOrRedirect` sets the cookie, `GET` lets a matching
  cross-site resume through and clears the cookie, the reserved name is refused at load.
- README §4, CHANGELOG `## 0.11.2`, versions, lockfile.
- Done when: pwa tests, typecheck, lint pass.

## Progress
- [x] Phase 1: the resume key (b82bd57; tests first: 8 red, then share-route 34/34, pwa 492/492, typecheck, eslint, language gate)
