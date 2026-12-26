---
change_id: testing-bench-collections-2111
verdict: approved
---

# Plan review

- Intent covered: proposal point 1 (an opt-in preload with counts, totals, the longest pause and pauses over a
  threshold) is phase 1 and the `collections` option of phase 2; point 2 (the line beside the memory verdict and the
  numbers returned) is phase 2.
- Compatibility: every new field is optional; without `collections` the server's arguments and the report are those of
  0.13.0.
- Robustness: an out-of-memory kill keeps the numbers of the last second (periodic write); atomic rename avoids torn
  reads; the stop wait only applies with the watch on.
- Tests: counts and lines exact on recorded pauses; real Node pauses checked only for shape and consistency.

Verdict: approved.
