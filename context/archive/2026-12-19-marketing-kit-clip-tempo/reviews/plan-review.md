# Plan review: marketing-kit-clip-tempo

Verdict: approve. Every reader of clip seconds downstream of `prepareFootage` (EDL, captions, overlays, declick, the
speech track, the draft) reads the prepared duration and the answered words, so one boundary keeps them in one time
base; the readers of the source (`prepareClipSounds`, the paid steps and their caches) are given source seconds
explicitly. Tempo 1 is guarded to add nothing. No findings.
