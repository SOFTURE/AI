---
change_id: ci-usage-runnerless-jobs-2146
verdict: approved
---

# Plan review

- Intent covered: runner-less jobs cost 0, both null and empty runner names are tested, the queue time stays visible
  as a note, old cache entries are re-read (the issue's two done criteria).
- Compatibility: the JSON keeps `schemaVersion: 1` and only gains `queuedJobs`; `JobRecord` gains a required field,
  hence a minor version. Nothing in the repository imports the package.
- Risk: a job that ran but reports no runner name would drop to 0. GitHub fills `runner_name` for every acquired job,
  including self-hosted and Ubicloud runners, so this is accepted.
- Evidence is agent-runnable: unit tests and gates; the next weekly report shows the effect.

Verdict: approved.
