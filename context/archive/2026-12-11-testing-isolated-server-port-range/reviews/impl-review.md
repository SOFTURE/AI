---
change_id: testing-isolated-server-port-range
verdict: approved
---

# Implementation review

`freePortBase()` picks from 20000-31996 and probes base..base+3 on 127.0.0.1 before returning, retrying up to 50
times; every caller awaits it. The probes close before the test starts its server, so the "port is taken" test still
places its own blocker. The file passed 10 runs in a row with Chromium (8 of 8 each), ESLint with zero warnings and
tsc. Only the test changed; the published package is unchanged, so no release is needed.

Verdict: approved.
