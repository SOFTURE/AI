# Implementation review: files-picked-item-progress

Verdict: approve. Matches the plan; the body is only wrapped when a listener is given, so existing callers stream as
before. Errors through the pipe keep their identity (a dropped connection still surfaces as `TypeError`, so
`files.picker_failed` stays). No findings.
