# Plan review: ci-master-reuse-tested-tree

Verdict: approved (auto).

- Covers the three parts of the outcome: reuse of an identical tested tree that names the run, a reached scope for
  the other pushes, one full run a day.
- The release gate keeps its meaning: D1 and D2 keep "green on master" equal to "tested" (research §3); the reuse
  needs the identical tree and the identical green base, and every failure runs everything.
- Nothing before a merge changes: pull request runs keep every job; the new step only records `github.sha`.
- e2e.yml is untouched (opt-in env), leaving CU-2 its own change; CU-4 can still fold the small jobs.
- Minutes: before from the #2187 report; after is an estimate from research §5 until the roadmap's re-measure.
