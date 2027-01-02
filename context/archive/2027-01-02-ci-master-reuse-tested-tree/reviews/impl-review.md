# Implementation review: ci-master-reuse-tested-tree

Verdict: approved (auto).

- Matches the plan. A reuse needs the same tree and the same first parent as a merge commit a green pull request run
  named, and that parent must be the tested base; anything else tests the reach since the base, and every API or git
  failure answers "everything runs".
- The release gate keeps its meaning: master-gates.mjs is unchanged and still needs a successful push run; a green
  push run now means "tested relative to a green master commit" (by induction from a full run), and a red daily
  or manual full run forces everything until a run is green.
- Pull requests lose nothing: every job still runs (no `reused` on `pull_request`), with the same scope as before.
- e2e.yml is untouched (no `CI_REUSE_WORKFLOW`), so CU-2 brings its own change.
- The step name carries only `github.sha`, a value the workflow sets: no user text reaches a shell.
- Shallow checkout of 31 commits covers the 30-commit window; beyond it everything runs.
