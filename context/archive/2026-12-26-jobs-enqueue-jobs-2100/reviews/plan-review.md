# Plan review: jobs-enqueue-jobs-2100

Verdict: approved (auto).

- Covers every ask of #2100: the function and limit (1), order and per-entry answer with in-batch dedup (2), the
  caller's handle (3), checks before any write (4), tests incl. statement ceiling, transaction and both drivers (5).
- Statement count is fixed per round (1 insert, at most 1 read), independent of batch size.
- Unkeyed rows matched by ascending id: sound for one `INSERT ... VALUES`; tested on both drivers.
- In-batch duplicates are collapsed before the insert, so a later entry never wins over the first (same as sequential
  calls).
- Version deviation from the issue recorded (D1).
