# Implementation review: e2e-themes-reuse-tested-tree

Verdict: approved (auto).

- Matches the plan and extends CU-1's script instead of copying it: one step name, one env switch, one base walk.
- The match is sound: a reuse needs the tested merge commit's files and its first parent's files, as far as the
  workflow reads them, to equal the pushed commit's and the green tested base's. Every API failure, a truncated tree
  or a comparison over its budget answers "not reused", and the push tests its reach as before.
- ci.yml keeps tree identity (no filter, no tree read). Dropping CU-1's "first parent is the base" is safe there: equal
  trees of the tested commit and the push, and of its parent and the green base, are the same content.
- The filters in the env are the workflows' own `on.push` lists, held equal by `ci-workflows.test.ts`.
- Pull requests lose nothing: every job still runs on them; themes adds no job to them (`changes` runs on push only,
  and `!cancelled()` keeps `visual` and `coverage` running when it is skipped).
- No release gate, deploy check or security scan is touched; the step name carries only `github.sha`.
