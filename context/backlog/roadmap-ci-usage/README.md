# Backlog: roadmap ci-usage

Prepared entries of the queued roadmap [`roadmap-ci-usage.md`](../../foundation/roadmaps/roadmap-ci-usage.md)
(WORKFLOW §5.1): the CI minutes savings measured by issue #2187. An entry moves to `context/changes/` only when the
owner starts the roadmap or takes the item.

| ID | Entry | Title | Condition | Kind |
| --- | --- | --- | --- | --- |
| CU-1 | [`ci-master-reuse-tested-tree`](ci-master-reuse-tested-tree/change.md) | A push to master does not test again what its pull request tested | the owner's word | start |
| CU-2 | [`e2e-themes-reuse-tested-tree`](e2e-themes-reuse-tested-tree/change.md) | e2e and themes reuse the pull request's result on master | CU-1 done | dependency |
| CU-3 | [`codeql-advanced-setup`](codeql-advanced-setup/change.md) | CodeQL analyses what changed, with a weekly full scan | the owner's word; the owner turns CodeQL default setup off after the merge | owner |
| CU-4 | [`ci-fold-small-jobs`](ci-fold-small-jobs/change.md) | The one-minute jobs run inside the jobs that already start | the owner's word | start |
| CU-5 | [`ci-rerun-failed-only`](ci-rerun-failed-only/change.md) | A red run is rerun job by job, and the flaky tests are fixed | the owner's word | start |
