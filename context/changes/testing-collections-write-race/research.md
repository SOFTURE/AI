# Research: testing-collections-write-race

## Findings
- `foundation/testing/src/bench/collections.ts`: the interval chains `writeCollectionsFile` (`fs.promises.writeFile`
  then `rename` of `<file>.next`), errors swallowed; `stop()` and the start call `writeCollectionsFileSync` on the same
  `<file>.next`. `fs.promises` work runs on the libuv thread pool, concurrently with synchronous code on the main
  thread, so an in-flight async rename can move `<file>.next` between the sync write and the sync rename (the ENOENT in
  CI), and an in-flight async write/rename can land after the stop's write and leave an older report.
- Reproduced: 300 watches, each with its own file, `intervalMs: 1`, stopped after 2 to 5 ms: every run fails with the
  same ENOENT.
- The report is about 200 bytes, written once a second in the benchmarked server.

## Options
1. Separate temp names for the two writers: the throw goes, the stale overwrite after the stop stays possible.
2. Every write synchronous on the main thread: writes never overlap and the stop's write is the last one. Cost: one
   ~200-byte synchronous write a second in the server.

Recommended: option 2.
