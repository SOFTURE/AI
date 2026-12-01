# Plan: deploy-init-report-job

## Approach
- Template: add the example's `report` job after `deploy`, with `uses: SOFTURE/AI/.github/workflows/deploy-report.yml@{{workflowsRef}}`
  and a one-line comment; the top-level `permissions` comment names `report` too.
- `init`: a `listReportJobWarnings({ dir, skipped })` in `init-command.ts`: when `.github/workflows/deploy.yml` was kept
  and its text does not contain `deploy-report.yml`, warn that the kept caller has no `report` job, so releases get no
  Deployments table, and name the job to add (`examples/deploy.yml`) or `--force`.

## Phases
### Phase 1: the report job and the warning (TDD)
- Tests first (red): `generate.test.ts`: the jobs are `build`, `deploy`, `report`; the report job equals the example's
  `report` job; it is pinned to `--workflows-ref`; `init-cli.test.ts`: a kept caller without `deploy-report.yml` gets the
  warning, a kept caller with it (and a freshly written one) gets none.
- Code: template, warning, README row, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run tools/deploy` passes; typecheck, lint (with the language gate) and the deploy build pass.

## Decisions (auto)
- Same job as the example (`needs: [build, deploy]`, `if: always() && needs.build.result == 'success'`): a failed
  deploy still reports its status, a failed build has no artifact to report.
- A warning, not a rewrite, for a kept caller: the app owns that file; `--force` stays the way to regenerate it.
- Match on `deploy-report.yml` in the kept file's text, so a pinned or renamed job still counts.
- Patch release: a template fix and a new warning, no API change.

## Progress
- [x] Phase 1: the report job and the warning (TDD) (7173d88; red first: `npx vitest run tools/deploy/src/init/generate.test.ts tools/deploy/tests/init-cli.test.ts` 6 failed on the missing `report` job and warning; after: `npx vitest run tools/deploy tests/repo` 88 files, 1960 passed, 99 skipped (`deploy-workflows.test.ts` after `apt-get install openssh-client`, 319 passed); `npm run typecheck`, ESLint on the touched files, `npm run lint:language` and `npm run build` pass)
