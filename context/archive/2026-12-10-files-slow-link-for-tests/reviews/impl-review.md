# Implementation review: files-slow-link-for-tests

Verdict: approve.

- Drift from plan: none.
- Gates: typecheck, ESLint and the language gate green; the five tests green in three runs in a row.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `incoming.socket` is null once the exchange ends, so a close after the `502` threw. | Fixed: the socket is kept when the request arrives. |
| 2 | Suggestion | `mostInFlight` counts HEAD requests too. | Kept: the sender sends its HEAD before any PUT, so the peak is the PUTs'. |
