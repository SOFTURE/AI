# Plan review: ui-text-area-field

Verdict: approve. The field reuses `TextField`'s hooks, so replay and error wiring cannot drift; the red tests import
a symbol that does not exist yet. Splitting the frame keeps `INPUT_CLASS` byte-for-byte (existing tests assert it),
so no current look changes. Measuring `scrollHeight` is the portable choice; tests drive it by stubbing
`scrollHeight` in happy-dom. Additive API, so the batch release can be a minor or patch as the coordinator decides.
