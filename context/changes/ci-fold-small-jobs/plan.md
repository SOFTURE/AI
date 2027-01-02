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
