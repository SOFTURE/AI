# Plan: e2e-themes-reuse-tested-tree

## Approach
- `scripts/ci/tested-base.mjs` (CU-1's mechanism, extended, not copied): a path filter (`all`, `paths`, `ignore`)
  read from `CI_REUSE_PATHS` / `CI_REUSE_PATHS_IGNORE`; `isSameTestedTree` compares content under that filter:
  tree(P) vs tree(base) and tree(T) vs tree(HEAD), where a difference only in excluded files counts as equal. With no
  filter (ci.yml) that is tree equality. Trees are compared through `GET /git/trees/{sha}`, level by level, with a
  call budget; over budget or any failure means "not the same" (the push tests its reach instead).
- `scripts/ci/affected.mjs` passes the filter to `planMasterPush`.
- `e2e.yml`: `changes` gets `fetch-depth: 31`, `actions: read`, the `Tested merge commit` step, `CI_REUSE_WORKFLOW:
  e2e.yml` and `CI_REUSE_PATHS_IGNORE`; a reuse writes every area false, so every job skips. A master push gets a
  concurrency group of its own (as ci.yml) so no master run is cancelled.
- `themes.yml`: a `changes` job on master pushes only (pull requests keep their two jobs, no extra minute) with the
  same wiring and `CI_REUSE_PATHS`; `visual` records the tested merge commit on pull requests; `visual` and `coverage`
  skip only on `reused == 'true'`. Per-commit concurrency on master pushes.
- Tests: `ci-tested-base.test.ts` (filter parsing, matching, content comparison), `ci-affected.test.ts` and
  `ci-workflows.test.ts` (wiring, env equals the `on.push` filter).

## Decisions (auto)
- D1 Relevance = the workflow's own path filter (research §3): the filter already decides whether the workflow runs.
- D2 Drop CU-1's "first parent is the base" in favour of content equality of P with base and T with HEAD: needed
  because the roadmap-sync commit sits between every two merges (research §2); for ci.yml it stays a tree identity.
- D3 Env value + a test that it equals `on.push`, not a YAML parser in the `changes` job (no `npm ci` there).
- D4 themes.yml's `changes` job runs on master pushes only; on a pull request `visual` carries the tested-commit step.
  Jobs use `!cancelled()` so a skipped `changes` does not skip them.
- D5 Per-commit concurrency on master pushes for both workflows (as ci.yml): a cancelled run breaks the base.
- D6 No daily full run for e2e/themes: it would cost about as much as the saving; a red manual run still forces
  everything (findTestedBase), and every pull request keeps all its jobs.
- D7 Tree comparison budget: 40 tree reads per comparison; beyond it the push is not reused.

## Phase 1: content match in tested-base.mjs (red first)
- Red: new cases in `ci-tested-base.test.ts` for the filter and the content comparison.
- Then the filter, matcher, tree walk and `planMasterPush`/`affected.mjs` wiring.
- Done when: ci repository tests green.

## Phase 2: workflow wiring
- e2e.yml and themes.yml as above; `ci-affected.test.ts` and `ci-workflows.test.ts` updated.
- Done when: typecheck, lint (language gate), repository tests green; actionlint clean in CI.

## Risks and rollback
- A wrong reuse would hide a red e2e or visual test on master. Guarded by equal relevant content of both the tested
  commit and its base, a green base on master, and "not reused" on any failure. Pull requests lose nothing.
- Rollback: revert the PR; master runs go back to `before...after` (e2e) and full runs (themes).

## Progress
- [x] Phase 1 (d297015): red first (the new `ci-tested-base.test.ts` cases failed: no `readPathFilter`,
  `isRelevantPath`, `isSameTestedContent`), then the path filter, the GitHub pattern matcher, the level-by-level tree
  comparison through `GET /git/trees/{sha}` (budget 40 reads) and `planMasterPush({ filter })`, passed on by
  `affected.mjs`. Checked against the live repository on the push of d61e7ad with e2e.yml's filter: reused the
  pull request run https://github.com/SOFTURE/AI/actions/runs/53278760376 (tested f3531c9), whose first parent
  differs from the tested base only under `context/`; without a filter (ci.yml) the same push is not reused.
- [x] Phase 2 (b14ad87): e2e.yml (`changes` with 31 commits, `actions: read`, the `Tested merge commit` step,
  `CI_REUSE_WORKFLOW: e2e.yml`, `CI_REUSE_PATHS_IGNORE` = its `paths-ignore`, per-commit master concurrency);
  themes.yml (`changes` on master pushes only with `CI_REUSE_PATHS` = its `paths`, `visual` records the tested commit,
  `visual` and `coverage` skip only on a reuse, per-commit master concurrency). Gates: typecheck, ESLint, language
  gate, actionlint 1.7.7 on both workflows clean; repository tests 48 files passed (deploy-workflows needed
  `openssh-client` in the container).
- [x] Minutes a week, before (#2187 report, 2026-12-26 to 2027-01-02): master e2e 528 (40 runs), master themes 214
  (about 30 runs). After, estimated: about three of four merges reused at about 1 minute (e2e) or 0.5 minute (themes),
  the rest unchanged, so e2e about 170 and themes about 70, saving about 500. Pull request runs keep every job and
  themes adds no job to them. The after figure is measured at the next check (weekly `ci-usage` report and
  `ci-usage-check.yml`), per the owner's word in issue #2194.
