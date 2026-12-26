# Plan review: marketing-kit-photo-cover-memory

Verdict: approve.

- Every proposal of the issue has a step or a recorded reason (D3, D4); the out-of-scope rule (same covers) is
  checked by a byte comparison over a matrix, not by the existing pixel tests alone.
- The window falls back to the full frame when the text touches its edge, so a text that does not fit still gets the
  same verdict and error.
- The memory test measures resident memory in its own file (Vitest forks), with a ceiling far from both the before
  and the after value, so it does not flap on a loaded runner.
- Concurrent probes keep their order in `people.positions` (Promise.all keeps it).
