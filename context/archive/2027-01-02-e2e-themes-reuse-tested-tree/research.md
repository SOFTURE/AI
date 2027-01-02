# Research: e2e-themes-reuse-tested-tree

## 1. What a master push of e2e.yml and themes.yml runs today
- `e2e.yml` (`paths-ignore`: docs/, context/, `*.md`, `**/README.md`, LICENSE): the `changes` job runs
  `scripts/ci/affected.mjs` without `CI_REUSE_WORKFLOW`, so a push compares `before...after`; the example-app jobs
  (e2e, e2e-workers, container), deploy-init and backup-integration run when their area is reached. The jobs of a
  merged pull request reach the same areas again on master.
- `themes.yml` (`paths`: themes/, package-lock.json, the workflow): no `changes` job; `visual` and `coverage` run in
  full on every matching push. Release bumps change package-lock.json, so most merges trigger it.
- Measured (#2187 report, 2026-12-26 to 2027-01-02): master e2e 528 min/week, master themes 214 min/week.
- Both share one concurrency group per ref with cancel-in-progress, so a quick second merge cancels the first's run
  (b25f810, 26293d1 in the last week): a cancelled run is never a tested base.

## 2. Why CU-1's match alone never fires here
- CU-1 (`scripts/ci/tested-base.mjs`) reuses a pull request run only when the merge commit it tested has the pushed
  tree and the same first parent, and that parent is the tested base.
- After every merge `roadmap-sync.yml` pushes a `context/` commit to master. It triggers neither workflow (path
  filters), so it never gets a run, and every next merge has it as first parent: checked on the last 25 first-parent
  commits (e.g. d61e7ad on bc97e79, 27f68d9 on be6e251). The tested base is then the merge before, and the pull
  request tested a tree with or without the sync commit's `context/` files. Identity of trees and parents fails
  although nothing the workflow reads differs.

## 3. What "the same tested content" means for a filtered workflow
- A workflow's own path filter says which files can change its result: e2e.yml ignores its `paths-ignore`; themes.yml
  reads only its `paths`. The same filter already decides whether the workflow runs at all.
- A pull request run of merge commit T (first parent P) tested T's relevant files, relying on P for the areas the pull
  request did not reach. So reuse is sound when P's relevant files equal those of the tested base B (green on master)
  and T's relevant files equal those of the pushed commit M. For ci.yml (no filter) this is tree(P) == tree(B) and
  tree(T) == tree(M): the same content CU-1 requires.
- Comparing T with M needs T's tree, which is not in the shallow checkout (T is a `refs/pull/N/merge` commit). The
  Git Data API serves any tree by SHA (`GET /git/trees/{sha}`); comparing two trees level by level, descending only
  into subdirectories whose SHA differs and skipping those the filter excludes as a whole, takes a handful of calls.

## 4. Where the filter comes from
- The `changes` job runs before `npm ci`, so it cannot load a YAML parser. The filter goes to the script as an env
  value (`CI_REUSE_PATHS` or `CI_REUSE_PATHS_IGNORE`, one pattern a line) and a repository test keeps it equal to the
  workflow's `on.push` filter. GitHub's filter syntax in these files uses only `*` and `**`.

## 5. How often reuse would apply
- e2e: 40 master runs in the last week; every merge commit's pull request ran e2e (same filter). themes: ~30 master
  runs, all from pull requests that ran themes. With the content match, a merge whose pull request's last green run
  saw the same relevant files on a relevant-equal base is reused (~1 min); the roadmap's estimate is ~450 min/week.
