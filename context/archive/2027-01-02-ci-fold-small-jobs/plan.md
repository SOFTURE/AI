# Plan: ci-fold-small-jobs

## Approach
- `ci.yml`: the `workflows` (actionlint) and `build` jobs become steps of `static`, renamed
  `static gates (typecheck, lint, language, actionlint, build)`. Order: checkout, actionlint (install, lint), setup-node,
  `npm ci`, typecheck, lint, build. Every gate after the first runs with `!cancelled()` and the install that it needs
  succeeded, so one run names every red gate. Timeout stays 15 minutes.
- `e2e.yml`: `container` and `deploy-init` become one job `images` ("example app images (ops recipe, softure-deploy
  init)") gated on `deploy`; deploy-init always, the container recipe only when `example-app` is reached and also
  after a red deploy-init. Timeout 25 minutes.
- Tests: `ci-affected.test.ts` (gates and gated jobs, the merged job's steps and the `deploy` ⊇ `example-app` area
  invariant the merge relies on), `ci-workflows.test.ts` (static carries every gate, each after the first runs past a
  red one). Comments that name the `container` job follow.

## Decisions (auto)
- D1 `changes` stays a job of its own: every other job reads its outputs and tested-base.mjs reads its step.
- D2 Only container and deploy-init merge in e2e: the e2e jobs already fill their minutes, backup has its own service
  and area.
- D3 The merged e2e job is gated on `deploy` alone, relying on `deploy` ⊇ `example-app`; a test holds the invariant.
- D4 Gate steps run with `!cancelled()` so no red gate hides another (research §4).

## Phase 1: tests first, then the workflows
- Red: the new expectations in `ci-affected.test.ts` and `ci-workflows.test.ts`.
- Then ci.yml, e2e.yml and the comments.
- Done when: typecheck, lint (language gate), repository tests green; actionlint clean locally and in CI; the pull
  request's ci and e2e runs show the merged jobs green.

## Risks and rollback
- A longer `static` delays the first red signal by about 30 s; the tests take longer anyway.
- Docker disk: the merged e2e job builds two images; the runner has well over 14 GB free.
- Rollback: revert the PR.

## Progress
- [x] Phase 1 (ebbf3b8): red first (8 new cases in `ci-affected.test.ts` and `ci-workflows.test.ts` failed: no
  `images` job, `static` without actionlint and build), then ci.yml (`static` carries actionlint, typecheck, lint with
  the language gate and the build, every gate past a red one; `workflows` and `build` jobs gone) and e2e.yml (`images`
  on `deploy`: deploy-init, then the container recipe when `example-app` is reached, past a red init; timeout 25).
  Comments naming the old jobs follow (`examples/next-app/README.md`, `container.mjs`, `init-image.mjs`). Gates:
  typecheck, ESLint, language gate (pre-commit), actionlint 1.7.12 on both workflows clean, the two test files 101
  passed. The pull request's ci and e2e runs are the check of the merged jobs on GitHub.
- [x] Minutes a week, before (GitHub API, the 7 days to 2027-01-02 10:40 UTC): ci 4,724 and e2e 1,154 billed
  minutes; of them the folded jobs 659 (static 468, actionlint 120, build 120 over 120 runs, reruns included minus the
  runs without them) and 354 (container 170, deploy-init 186). After, estimated from each run's own durations (static
  + 8 s actionlint + 25 s build; container + deploy-init - 10 s setup, one job): 503 and 301, so about 210 minutes a
  week fewer (ci about 156, e2e about 53), with the CU-1 and CU-2 master reuse already cutting the count of runs. The
  after figure is measured at the next check (weekly `ci-usage` report and `ci-usage-check.yml`), per the owner's word
  in issue #2194.
