# Implementation review: marketing-kit-estimate-known-files

Verdict: approve.

- `getClipCacheKey` calls `getClipCacheKeyFromHash`, and a test compares both on the same bytes: one key, two ways in.
- The estimate with true facts deep-equals the estimate without them (real ffmpeg), cached and uncached, with
  isolation, a trim, a b-roll clip and prompt music.
- "No probe, no read" is proven on files ffprobe cannot read and with a hash that is not the file's.
- Each unusable fact falls back alone; an unknown clip id in `knownFiles` changes nothing.
- `findFootageProblems` now takes `Pick<FootageProbe, "duration">`: it read nothing else; callers are unaffected.
- Risk accepted, by contract: a caller that hands over a stale fact gets an estimate for it. The README and the
  option's comment say the facts must belong to the exact file.
