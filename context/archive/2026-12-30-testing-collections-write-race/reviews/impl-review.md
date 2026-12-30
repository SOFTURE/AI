# Implementation review: testing-collections-write-race

Verdict: approved.

- Matches the plan: one module, its test, the changelog and the patch bump; `writeCollectionsFile` stays exported.
- The cause is removed, not hidden: with one writer thread no write can overlap another, so both the ENOENT and the
  stale overwrite after the stop are gone. The test failed before the fix and passes repeatedly after it.
- The periodic write swallows its error on purpose (retried next tick, commented); the stop's write still throws, as
  before.
- No test was loosened; the original #2111 test is unchanged.
