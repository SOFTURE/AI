# Implementation review: backup-future-dated-key

Verdict: approve. `selectNewestKey` skips keys dated after `notAfter`; `resolveKey` passes now plus 5 minutes when it
picks the newest and still takes a named key as named; restore, fetch and verify pass their `now`, so verify's age
check only sees ages above minus 5 minutes. The new tests failed before the fix (the future key was chosen) and pass
after it against the fake S3 store; the existing backup and repository tests pass. Both new parameters are optional,
so the exported API stays source-compatible and 0.1.5 is a patch. The version is bumped in `package.json`,
`module.json`, the module manifest, the lockfile and the example workflow's pin.
