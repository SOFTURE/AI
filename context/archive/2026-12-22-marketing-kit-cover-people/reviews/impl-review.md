# Implementation review: marketing-kit-cover-people

Verdict: approve.

- Drift: none; every planned case is in `people.test.ts`, `cover-people.test.ts` or `photo-cover-people.test.ts`.
- Correctness: `auto` with no position that fits falls back to `lower`, so the layout's own error (too long, a missing
  glyph) is answered instead of a vaguer one. Detail ties keep the first position (top before upper).
- Errors: a detector that cannot load from `peopleModelsDir` is an answer naming the folder, not a throw.
- Risk noted in the README: a person the detector misses is not avoided.
