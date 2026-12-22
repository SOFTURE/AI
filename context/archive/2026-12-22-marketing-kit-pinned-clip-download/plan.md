# Plan: marketing-kit-pinned-clip-download

## Approach
One phase, tests first: a pinned GET transport in `download.ts`, used when no `fetch` is given.

## Phases
### Phase 1: pinned transport
- Tests first (`download.test.ts`), with a local HTTP server on 127.0.0.1:
  - `resolveHost` answers a public address for the check and 127.0.0.1 at connect: `input` failure, the server saw
    no request;
  - the pinned transport (address rule allowing loopback for the test) answers a body, a 302 as it is (not followed)
    and a 204 with no body; a caller's abort rejects.
- Code: `createPinnedFetch` in `download.ts`, the default transport of `downloadClip`.
- README "Clip URLs", CHANGELOG 0.76.2, version.
- Done when: marketing-kit download and pipeline tests, typecheck and lint pass.

## Progress
- [x] Phase 1: pinned transport (96def37; download and pipeline tests, typecheck and lint green locally)
