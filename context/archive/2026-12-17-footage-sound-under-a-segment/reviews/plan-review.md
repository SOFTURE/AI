# Plan review: footage-sound-under-a-segment

Verdict: approve. One optional field on the segment, checked and mixed where `audio` already is, keeps every existing
EDL and argument list unchanged. The draft and the render share `buildSpeechArgs`, so they cannot drift. Captions stay
on the segment's own words by construction (`remapWords` never reads the bed). No findings.
