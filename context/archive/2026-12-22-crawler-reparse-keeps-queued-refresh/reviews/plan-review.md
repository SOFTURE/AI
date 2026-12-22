# Plan review: crawler-reparse-keeps-queued-refresh

Verdict: approve. The conditional update closes the race without a lock: the check and the write are one statement.
`updatedAt` changes on every write to a task, so a task that was refreshed and fetched again in between is also left
alone. The test reproduces the interleaving deterministically with a promise the test releases. The report gains one
field; existing callers keep working.
