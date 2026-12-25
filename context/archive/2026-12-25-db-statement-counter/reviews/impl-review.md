# Implementation review: db-statement-counter

Verdict: approve.

- Matches the plan and the issue's API: `recordStatements`/`countStatements` (`statements`, `inTransaction`,
  `transactions`), `installStatementCounter`, a preload for `node --import` that answers over IPC and exits on
  disconnect, `pg` resolved from the working directory.
- Every test the issue lists exists and runs against real drivers. The restore test checks the own-property
  descriptors, so the #785 guard is back in place, and a later transaction misuse still rejects.
- `recordStatements` restores own properties exactly (deletes what it added, redefines what was there), so a client
  without the guard is left as it was.
- `testing` gains devDependencies `@electric-sql/pglite` and `esbuild` (test only); the lockfile changes only those
  two lines. Runtime `pg` stays an optional peer, loaded lazily; the declarations use local types.
- The fixture server imports `pg` from the repository root, the same CJS instance the preload resolves from the
  child's working directory.
- Nothing left open.
