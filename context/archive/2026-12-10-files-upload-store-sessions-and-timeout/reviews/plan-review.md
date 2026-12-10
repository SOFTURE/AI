# Plan review: files-upload-store-sessions-and-timeout

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A timer left running after an answer would abort a later read of the body. | Accepted: the timer is cleared in `finally`; test (d) waits past the timeout and checks no signal was aborted. |
| 2 | Warning | The race leaves `given` rejecting with nobody listening. | Accepted: the race attaches its handler at once, and `finally` adds a no-op catch. |
