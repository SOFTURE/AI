# Plan review: jobs-enqueue-follow-up

Verdict: approved (auto).

- The fix targets the cause (joining a job that already read its input), not the symptom; the default keeps every
  existing caller as it is.
- Safety argument holds: a joined pending job starts after the caller's commit; a new job does too.
- Race between read and insert is covered by the conflict retry; the round limit matches `enqueueJob`.
- Statements per call: one read plus one insert (plus repeats on a race), independent of data size.
- Tests cover running, pending, both-running, key freed, refusals and the unchanged default.
