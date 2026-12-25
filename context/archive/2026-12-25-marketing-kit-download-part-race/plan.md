# Plan: marketing-kit-download-part-race

## Approach
`writeCapped` keeps its file stream; when `pipeline` rejects it waits for the stream's `close` (unless already closed)
and then rethrows, so the caller's cleanup runs after the file exists.

## Decisions (auto)
- D1 Wait inside `writeCapped`, not in `downloadClip`: the stream is created there, and every failure path (cap, abort,
  time limit, network error) gets the same guarantee.
- D2 The regression test holds back `fs.open` of the write stream through a `vi.mock("node:fs")` wrapper (`fs` option
  of `createWriteStream`), which makes the race deterministic instead of waiting for a loaded runner.

## Phase 1 (red test first)
- Test "leaves no part file when the first chunk already passes the cap" with a 30 ms open delay: fails before.
- Fix in `writeCapped`; CHANGELOG 0.83.1; version bump in the same PR.
- Done when: footage tests, typecheck, ESLint, language gate green.

## Progress
- [x] Phase 1 (9a6c078): red first (the new test failed: `expected [ 'clip.mp4.part' ] to deeply equal []`), then
  green with the wait in `writeCapped`. footage tests 1692 passed; ESLint clean; pre-commit typecheck and language
  gate green. Version 0.83.1 with its CHANGELOG entry.
