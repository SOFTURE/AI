# Plan review: deploy-tested-tree-duplicate-runs

Verdict: approved. The change stays inside `check_runs`, so the tag's own commit, the pull request's newest commit and
its earlier commits all get the same rule, and no API call is added. Soundness: the answer still needs a completed
success of every matched name on the very commit whose tree equals the tag's; what changes is only that a run which
judged nothing (skipped, cancelled) no longer vetoes it. Checked against the existing tests: "a skipped check" (the
only `static` run skipped) and the head whose shards were all skipped keep their answers and messages. Finding
(Warning, accepted): a glob must not let one passed shard cover another shard's skipped run; the plan compares whole
names and has a test for it.
