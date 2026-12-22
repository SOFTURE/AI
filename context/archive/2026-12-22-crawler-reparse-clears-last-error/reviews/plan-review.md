# Plan review: crawler-reparse-clears-last-error

Verdict: approve. One field in one update brings a failed re-parse in line with a fresh crawl's parse error. The
test starts from the state that shows the bug (an `unavailable` task with a parser's code in `lastError`) and fails
without the fix. No API or schema change, no new dependency.
