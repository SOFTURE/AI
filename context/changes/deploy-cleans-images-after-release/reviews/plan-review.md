# Plan review: deploy-cleans-images-after-release

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A deploy that fails at the cleanup reports the release failed while the new tag is live; the workflow then skips verify. | Accepted: same contract as the cron and post-up steps ("rolls nothing back"); the message names the step, and only a listing failure fails (a refused `image rm` keeps the tag and goes on). |
| 2 | Warning | `kept_releases` must hold the new folder; the settings step plans before the pull. | Accepted: the release folder is unpacked before the settings step, and a test pins the kept tags after a deploy. |
| 3 | Suggestion | Pruning the build cache at a deploy could slow the next build on a host that builds. | Accepted as is: only cache unused for 24 h goes, the same filter `maintain` uses nightly. |
| 4 | Suggestion | A deploy's step list grows by five lines; the release report parser must not choke. | Checked: `src/notes/release-report.ts` reads only the steps it names (backup, row counts) and the `result` line; other step lines are ignored. |
