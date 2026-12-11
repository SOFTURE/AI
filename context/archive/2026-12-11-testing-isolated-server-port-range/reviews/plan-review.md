---
change_id: testing-isolated-server-port-range
verdict: approved
---

# Plan review

The fix addresses both collision sources: outgoing connections (range below every common ephemeral range) and
other test files (probe before use). The probe closes its listeners before the server starts, so the test's own
"port is taken" case still controls its blocker explicitly. The widest block a test uses is base+3 (the Playwright
fixture uses base and base+1, the slot test base+2), so four probed ports cover every test.

Verdict: approved.
