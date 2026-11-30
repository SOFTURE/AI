# Research: ci-master-runs-complete

## Findings
- `.github/workflows/ci.yml`: `concurrency.group: ci-${{ github.event.pull_request.number || github.ref }}` with
  `cancel-in-progress: true`. Every push to master shares the group `ci-refs/heads/master`.
- `ci.yml` push runs on master since 2026-11-26: 13 success, 10 cancelled, 1 failure. The cancelled ones include
  7546577, 8eeff8c and f8aa34c, the commits that seo 0.2.4, mcp-access 0.7.11, security 0.2.13 and auth 0.2.25 were
  released from.
- `scripts/release/master-gates.mjs` answers `run` for a cancelled run; the release log shows it waiting 3.5 minutes
  for the master run, which then got cancelled, and `Gates` running for 25 minutes
  ([job](https://github.com/SOFTURE/AI/actions/runs/46384275548/job/141730591505)).
- Even with `cancel-in-progress: false`, GitHub keeps one pending run per group and cancels an older pending one, so
  a single shared group cannot guarantee a run for every commit. A group per commit on push can.
- `tests/repo/ci-workflows.test.ts` pins the group to contain `github.event.pull_request.number || github.ref` and
  `cancel-in-progress: true` for `ci.yml` and `e2e.yml`.
- `wt-main-ci.py` (skills) reports `superseded` when every run of a commit was cancelled; it keeps working when runs
  are no longer cancelled (it then reports green or red).
- Cost: a master run is 6 to 10 minutes on 4 shards; at most about 10 more master runs a week, against about 25
  minutes saved per release that no longer repeats the gates. Public repository: standard runners cost nothing.

## Options
1. On a push, group `ci.yml` by commit SHA (no run cancels another); pull requests and manual runs keep today's group
   (chosen: every master commit gets its verdict, releases skip their gates, wt-main-ci reads a real verdict).
2. `cancel-in-progress` only off for master: still loses pending runs in a burst of merges.
3. Let `master-gates.mjs` accept a green run of a later master commit: weaker evidence (a different tree).
