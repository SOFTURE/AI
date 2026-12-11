# Plan review: files-photos-picker

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Critical | Following redirects with `fetch` would forward the bearer token to any host a redirect names. | Accepted: `redirect: "manual"`, every hop checked before the request; test with a redirect to another host. |
| 2 | Warning | A body that breaks off mid-stream must leave no file and answer a code, not throw. | Accepted: an abort answers `files.picker_timeout`, a `TypeError` `files.picker_failed`; other errors (storage) propagate. Tests for each. |
| 3 | Suggestion | Google sends some numbers as strings (`"1080"`). | Accepted: numbers read from either. |
