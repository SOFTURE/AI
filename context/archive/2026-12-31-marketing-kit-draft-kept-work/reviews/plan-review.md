# Plan review: marketing-kit-draft-kept-work

- **Warning, accepted:** a piece's key must also cover files the graph reads that are not clips (a split screen's
  layer PNG, written anew each draft). Fix applied to the plan: every `-i` argument that is a file is hashed, resolved
  against the run's working folder; a `-i` that is not a file (a lavfi source) is keyed by its text.
- **Warning, accepted:** a non-talking clip's gain is the mean of the talking clips' gains, so its extraction key must
  hold the gain. It does: the key is the extraction's full arguments.
- **Suggestion, accepted:** count kept work as units (pieces kept, ffmpeg runs started) in tests, never time.
- **Checked:** `rmSync(draftDir)` at the start of a draft does not reach `keptPiecesDir` when the app puts it outside
  `draft/`; the option's doc says it must be.
- Verdict: proceed.
