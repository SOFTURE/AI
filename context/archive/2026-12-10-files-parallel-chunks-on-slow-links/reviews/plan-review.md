# Plan review: files-parallel-chunks-on-slow-links

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A lane that fails must stop the others, or a dead link keeps several requests hanging until their own timeouts. | Accepted: an internal controller aborted at the first failure; a test holds two chunks until it fires. |
| 2 | Warning | The upload page runs the sender in a page with no bundler; any new global must exist in every browser. | Accepted: only `AbortController` and `setTimeout`; the page script test gets them in its stand-in context. |
| 3 | Suggestion | A caller abort during a retry wait must not wait out the delay. | Accepted: the wait listens to the internal signal; tested with a 60 s delay. |
