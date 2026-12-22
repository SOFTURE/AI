# Plan review: marketing-kit-cover-text-offset

Verdict: approve.

- Safety: without `textOffsetPercent` the placement is the 0.78.0 one; no existing test changes.
- Contract: the fit check, the scrim and the tone probe all read the moved box.
- Scope: no right-hand column, no new dependency.
