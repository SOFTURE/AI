# Plan: deploy-tested-tree-duplicate-runs

## Approach

`check_runs` keeps its loop over the lines of `check-names` and over the runs. For each matching run: a completed
success records its name as passed; a completed `skipped` or `cancelled` run is remembered (name, status, conclusion);
anything else answers "false" at once with today's message. After the runs of one pattern, the first remembered run, in
API order, whose name has no success answers "false" with today's message, so a name with only skipped or cancelled
runs reads as before. A pattern that matched no run keeps its message. Names are compared whole (`grep -Fxq`), so a
glob such as `unit (*)` needs a success for every shard name it matched. Plain files under `$work`, no associative
arrays (bash 3.2).

## Decisions (auto)

- `cancelled` counts like `skipped` only next to a success of the same name: a cancelled run alone is still "false".
- `neutral`, `timed_out`, `action_required`, `stale` and `startup_failure` stay a doubt, as the caller asked: only the
  two conclusions that mean "did not run to the end and judged nothing" are passed over.
- No new input: the old strictness protected nothing, since a success on the same commit is the evidence either way.

## Phase 1: workflow, tests, docs, release (tests on the fake API, test first)

- Tests: success + skipped twin answers true; success + cancelled twin answers true; twin order does not matter;
  success + failed twin, + timed-out twin, + running twin answer false naming that run; skipped + cancelled without a
  success answers false; a glob where one shard name has only a skipped run answers false although another shard
  passed; the tag's own commit follows the same rule.
- Done when: `npx vitest run tests/repo/deploy-workflows.test.ts` and the repository gates pass; the new tests fail on
  the old step.

## Progress

- [x] 1.1 Workflow, tests, docs and deploy 0.7.31 (this branch; `npx vitest run tests/repo/deploy-workflows.test.ts`:
  332 passed; `npx vitest run tests/repo tools/deploy`: 2488 passed)
