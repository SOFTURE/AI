# Research: ci-master-reuse-tested-tree

## 1. What a master push of ci.yml runs today
- `.github/workflows/ci.yml` on `push` to master: `changes` (areas from the compare `before...after`), `static`,
  `workflows` (actionlint), `build`, and `test` in four shards over the **whole suite**: the test step reads
  `test-paths` only for `pull_request` (`github.event_name == 'pull_request' && needs.changes.outputs.test-paths || ''`).
  The area jobs (render, footage-image, host-ansible) already follow the areas on push.
- Measured (#2187 report, 2026-12-26 to 2027-01-02): master `ci` 2,456 min/week, about 48 min a run (51 runs).
  Whole-workflow baseline of the roadmap: about 7,302 min/week.

## 2. Who reads master's ci result
- `scripts/release/master-gates.mjs`: a tag release skips typecheck, lint and `npm test` when its commit has a
  successful `push` run of `ci.yml` on master (waits up to 30 minutes for a running one). That is the only reader.
- So a green master run must keep meaning "this tree is tested". Today it means "the whole suite passed on it".

## 3. When is a tree tested without the whole suite on it
- A pull request's ci tests the merge commit `refs/pull/N/merge` (`github.sha` of the run): its tree is the base
  tip B merged with the head, and the test scope is the packages the PR's files reach (with their dependents) plus
  `tests/`. That is sound only if B itself was tested: an untouched package is only as green as B.
- So the chain "tested relative to a green predecessor" holds by induction from a run of the whole suite. It breaks
  when the predecessor is red or not yet finished: a red commit X followed by a push that does not reach X's package
  would turn green over a broken package. Hence the base of a master push must be the newest first-parent ancestor
  whose ci run on master **succeeded**, not the push's `before`.
- A test that fails outside the code (time, the registry, flakiness) is not caught by a reached scope: one full run
  a day re-roots the chain; a red full run makes every following push run everything until one is green.

## 4. Finding the pull request's tested tree
- `GET /repos/{r}/commits/{sha}/pulls` gives the merged PR of a master commit (merge or squash), with `head.sha`.
- `GET /actions/workflows/ci.yml/runs?event=pull_request&head_sha=<head>` lists its runs, but a run does not record
  which merge commit it tested (`head_sha` is the PR head; `pull_requests[]` is empty after the merge, checked on the
  last 60 master pushes). So the PR run must name it: a step whose name carries `${{ github.sha }}` is readable
  through `GET /actions/runs/{id}/jobs` (`steps[].name`), and `GET /git/commits/{T}` gives its tree and parents.
- Reuse is safe when tree(T) == tree(M) and T's first parent == M's first parent == the green base. Identical tree
  and identical tested base mean the PR run tested exactly what master now holds.

## 5. How often reuse would apply
- Last 60 master pushes (2026-12-26 to 2027-01-02): 34 merge commits; in 30 the PR's last green ci run started after
  the merge's first parent was on master, and that parent had a green master run in 31. Squash merges (26) follow
  the same flow. So roughly three of four master pushes can end in a reuse (~1 min instead of ~48); the rest run
  their reached scope, typically one package and `tests/` (well under half of the whole suite).

## 6. Other readers of scripts/ci/affected.mjs
- e2e.yml's `changes` job runs the same script; its master reuse is CU-2. The new behaviour is switched on per
  workflow (an env naming the workflow whose runs count), so e2e keeps today's behaviour.
