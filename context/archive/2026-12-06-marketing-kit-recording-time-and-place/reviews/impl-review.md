# Implementation review: marketing-kit-recording-time-and-place

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Lookups of one key that start together could each miss an async cache before either registered its request. | Warning | Fixed: the in-flight entry is registered before the cache is read. |
| 2 | `createMemoryPlaceCache` had an unreachable `done` branch. | Suggestion | Fixed: eviction walks the keys in insertion order. |
| 3 | `parseRecordingTime` first refused times more than a day ahead of the clock: a server clock or a test date could drop a real recording. | Warning | Fixed: only an unset camera clock (before 1990) is refused. |
| 4 | Plan drift: none; the plan's tests and exports are all there. | — | — |
