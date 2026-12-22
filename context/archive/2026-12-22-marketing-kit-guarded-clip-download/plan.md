# Plan: marketing-kit-guarded-clip-download

## Approach
One phase, tests first. A new `src/footage/download.ts` (`downloadClip`) and `src/footage/public-address.ts`;
`pipeline.ts` calls `downloadClip` and checks ids at the start of `prepareFootage`.

## Phases
### Phase 1: guarded clip download
- Tests first (`download.test.ts`, `public-address.test.ts`, `pipeline.test.ts`), red before the code:
  - a fake `fetch` answering 302 to a link-local address: `ok: false`, `input`, the second hop never fetched;
  - a host name whose address is private (through `resolveHost`): refused before any fetch;
  - a public redirect followed to the file; more than 5 redirects refused; a scheme other than http(s) refused;
  - a declared `content-length` over the cap refused; a streamed body over the cap refused, no `.part` or file left,
    and the stream not read to its end;
  - a body that never ends: a `process` failure after `timeoutMs`; the caller's abort still rejects with its reason;
  - a downloaded file reused without a fetch;
  - `isPublicAddress`: loopback, private, link-local, CGNAT, ULA, mapped IPv4 refused; public v4/v6 allowed;
  - `prepareFootage` refuses a clip id or film id with a path separator, as an `input` failure.
- Code: `download.ts`, `public-address.ts`, `pipeline.ts` options and call, `index.ts` exports.
- CHANGELOG 0.76.1, package version.
- Done when: marketing-kit tests, typecheck and lint pass.

## Progress
- [x] Phase 1: guarded clip download (d598830; download, public-address, pipeline, tempo, paid tests, typecheck and lint green locally)
