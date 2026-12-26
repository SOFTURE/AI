# Implementation review: jobs-enqueue-jobs-2100

Verdict: approved.

- Matches the plan: one multi-row insert with the live-dedup conflict target, one read of the live jobs only when keys
  were taken, at most three rounds for keys freed in between; the statement count does not grow with the batch (test).
- Answers: keyed rows matched by `(queue, dedup_key)`, unkeyed rows by ascending id in input order; in-batch
  duplicates answer the first entry's id with `isDuplicate: true`, as sequential calls do. Ids themselves can differ
  from sequential calls (a conflicting single insert consumes a sequence value); the tests compare id positions.
- Every entry is checked (queue and `checkInput`) before the first statement; errors name the entry index and queue.
  `enqueueJob` keeps its messages and behaviour (its 13 tests unchanged and green).
- The read for taken keys filters queue and key sets separately and matches pairs in code, so a cross pair never
  answers an entry.
- Version 0.1.27 (0.1.26 already on npm), CHANGELOG and README present; manifest, package and lockfile versions in
  step (module test). No scope creep.
