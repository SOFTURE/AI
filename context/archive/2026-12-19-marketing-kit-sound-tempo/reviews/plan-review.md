# Plan review: marketing-kit-sound-tempo

Verdict: approve. Every place a sound effect or the music is turned into sound goes through `buildFilmMixArgs` or
`buildMusicArgs`, both pure and tested by their arguments, so the tempo is applied at two points and checked there.
Finding fixed in the plan: the cue's trim must follow the stretch (else a whoosh at 0.5 is cut at its file length
before it is slowed); phase 1 asserts the order. The composition's `<audio>` is not stretched, said in the decisions.
