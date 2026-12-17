# Implementation review: footage-sound-under-a-segment

Verdict: approve. The diff matches the plan: the bed is a third layer of the same `amix` (normalize off), present only
when set, so segments without one build the same strings as before (the existing render tests pass unchanged).
`validateEdl` reuses the `audio` span check for both fields. Isolation ignores the bed, as planned. No findings.
