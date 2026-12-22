# Implementation review: crawler-reparse-keeps-queued-refresh

Verdict: approve. The three updates became one `storeVerdict` call whose `WHERE` checks the id, the status (`done` or
`unavailable`) and the `updatedAt` read before the parser ran, with `RETURNING` telling whether it was stored; the
verdict-to-state mapping (`toTaskUpdate`) keeps the old behaviour, a block included. Every write to `tasks.updated_at`
comes from the app clock with millisecond precision, so the equality holds for an unchanged task. The new test
failed before the change and passes after it; README and CHANGELOG 0.1.4 name the new `skipped` count.
