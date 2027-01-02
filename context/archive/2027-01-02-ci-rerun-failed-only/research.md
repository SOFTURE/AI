# Research: ci-rerun-failed-only

## Question
How many minutes a week do reruns really cost SOFTURE/AI, once each job execution counts once (`@softure-ai/ci-usage`
0.3.0, issue #2191), which jobs needed them, and do agents rerun whole runs or only the failed jobs?

## Method
The same rule as `ci-usage` 0.3.0 (`dedupeJobs`): every run created 2026-12-26 to 2027-01-02 (the #2187 week) was
listed (`actions/runs?created=<day>`, paged), the runs with `run_attempt > 1` kept, and the jobs of every attempt read
(`runs/<id>/attempts/<n>/jobs`). A job of attempt 2 or later counts only when it ran again: it has a runner and its
(name, start) differs from every earlier attempt's job. Each execution is rounded up to a whole minute.

## Findings
Eight runs had more than one attempt in the week; together they re-executed 10 jobs for **16 minutes**:

| Run | Workflow | Attempts | Job re-executed | Minutes | Cause |
| --- | --- | --- | --- | --- | --- |
| 51891579250 | macos (master) | 2 | shell script tests on macOS | 4 | first attempt got no macOS runner (cancelled in the queue) |
| 52955580431 | macos (PR) | 2 | shell script tests on macOS | 4 | same |
| 52356824569, 52232710742 | macos (PR) | 2 | none (attempt 2 also got no runner) | 0 | same |
| 52213328142 | ci (PR) | 5 | host playbooks converge ×4 | 4 | Ansible Galaxy HTTP 503 |
| 52221485703 | ci (master) | 3 | host playbooks converge ×2 | 2 | Ansible Galaxy HTTP 503 |
| 52218593984, 52232710776 | ci (PR) | 2 | host playbooks converge | 2 | Ansible Galaxy HTTP 503 |

- The 408 rerun minutes of the #2187 research were 396 minutes of jobs that GitHub lists again under the new attempt
  (copies, issue #2191) plus about 12 to 16 minutes of real re-executions.
- **No test needed a rerun.** The failures were outside the repository: GitHub not acquiring a macOS arm64 runner,
  and Galaxy answering 503 for hours on 2026-12-28 (log of job in run 52213328142 attempt 5: `Error when finding
  available api versions from default (https://galaxy.ansible.com) (HTTP Code: 503, Message: Service Unavailable)`).
  The Galaxy outage is already handled since issue #2129 (PR #2132, 32b9773): three Galaxy tries, then the collections
  from PyPI. A macOS job that never gets a runner bills nothing.
- **Every rerun was "Re-run failed jobs".** In all eight runs the later attempts re-executed only the failed or
  cancelled job; the other jobs appear only as copies with their old runner and times. The "8 ci runs reran every job"
  of the #2187 research was the copy artefact that #2191 fixed, not whole-run reruns.
- Where reruns are started: by agents through `gh api -X POST repos/<owner>/<repo>/actions/runs/<id>/rerun-failed-jobs`
  (their harness allows only that form), and nothing in this repository (workflows, `AGENTS.md`, skills) starts or
  describes a whole-run rerun for failing CI. There is no rule to add.

## Conclusion
The item's premise is refuted: reruns cost about 16 minutes a week, not ~300, and none of them came from a flaky test.
There is nothing to fix without inventing work; the roadmap's CU-5 saving is about 0.
