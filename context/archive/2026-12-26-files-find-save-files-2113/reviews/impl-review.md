# Implementation review: files-find-save-files-2113

Verdict: approved.

- Matches the plan: `findFiles` drops non-uuid and repeated ids and sends one `id in (...)` select with `isLive` and
  the optional owner, none when no id is left; bounded by `MAX_FIND_FILES`.
- `saveFiles` checks every input (fields, expiry, one owner, batch size, the Workers path rule) before the first
  statement; one quota read before streaming; bodies stream one after another under `saveFile`'s meter; one
  transaction with the lock, one dedupe read, one quota read against the new bytes only and one multi-row insert.
  The statement count does not grow with the batch (test).
- Cleanup: every storage key is recorded before its write starts, so a throw from a body, a storage driver or the
  transaction, and every refusal, deletes all the batch's blobs; duplicates' blobs go after the commit.
- With dedupe the per-file stream cap does not subtract the batch's own bytes (a copy may answer a stored row); the
  transaction checks the exact total, so the quota still holds (test with an in-batch copy).
- `saveFile` keeps its behaviour (helpers only exported; its tests unchanged and green).
- Version 0.14.5 in package, module.json, src/index.ts and lockfile; CHANGELOG and README present. No scope creep.
