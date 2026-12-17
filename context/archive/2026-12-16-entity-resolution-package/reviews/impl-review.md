# Implementation review: entity-resolution-package

Verdict: approve.

- Matches the plan: D1 to D8 are implemented as written; every "Done when" of issue #1799 has a test (key
  normalisation for Polish and international phones and www / no-www domains, platform keys, thresholds, undo of a
  merge after later attaches, rejected pairs, the judge limit, the fake LLM), and the README has the twelve sections.
- Failure modes: a judge throw or an LLM error becomes `unsure` and queues the pair; a verdict is applied only after
  both sides are resolved again under the lock; an undo of an undone row is refused; admin actions authorize from the
  session before reading the form and accept only uuid ids.
- Noted, not blocking: candidate search is capped at `maxCandidates` and needs a shared key or name token (README
  limitations); the first npm publish of a new package needs the owner's `NPM_TOKEN` (scripts/release/README.md).
