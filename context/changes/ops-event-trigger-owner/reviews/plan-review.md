# Plan review: ops-event-trigger-owner

Verdict: approve. The filter is one condition in the routine query; every other object moves as before. The test
reproduces the case on a real Postgres and checks the outcome that matters (who owns the function, and that the
migrator cannot replace it), with its own roles and database dropped afterwards. No new dependency.
