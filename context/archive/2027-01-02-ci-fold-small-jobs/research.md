# Research: ci-fold-small-jobs

## 1. The small jobs, measured
Every job of ci.yml and e2e.yml that ran in the seven days before 2027-01-02 10:40 UTC (GitHub API, jobs of 112 ci
runs and 106 e2e runs; billed = each job rounded up to a whole minute):

| Workflow | Job | Jobs | Average | Billed min |
| --- | --- | ---: | ---: | ---: |
| ci | changed areas | 120 | 9 s | 120 |
| ci | actionlint | 120 | 8 s | 120 |
| ci | build packages | 120 | 44 s | 120 |
| ci | typecheck + lint + language | 120 | 206 s | 468 |
| e2e | changed areas | 106 | 9 s | 106 |
| e2e | example app container (ops recipe) | 66 | 119 s | 170 |
| e2e | deploy init image (softure-deploy init) | 73 | 122 s | 186 |
| e2e | backup integration (Postgres 17, S3) | 46 | 71 s | 91 |

The touched workflows billed 4,724 (ci) and 1,154 (e2e) minutes in that week.

## 2. What can share a runner
- **actionlint** needs only the checkout (a pinned, checksummed download and the runner's shellcheck). It runs
  whenever `static` runs (`reused != 'true'`). Folded into `static` it adds about 8 s.
- **build packages** is `npm ci` + `npm run build` (44 s, about 20 s of it `npm ci`). `static` already ran `npm ci`;
  the build adds about 25 s. Lint reads the source tree; ESLint ignores `dist/` (the build goes last anyway).
- `static` takes 206 s on average, 249 s at most; with both it stays near 4 to 5 minutes, far inside its 15-minute
  timeout.
- **changed areas** cannot fold: every other job reads its outputs (`needs: changes`), and the master-push reuse
  (`scripts/ci/tested-base.mjs`) reads its `Tested merge commit` step by name. Folding it into a job that always
  starts would serialise the tests behind the gates.
- **e2e container + deploy-init**: both build a Docker image of the example app (about 2 minutes each, 3 billed each).
  The `deploy` area is a superset of `example-app` (`scripts/ci/affected.mjs`: `deploy` = `@softure-ai/deploy` plus
  every package the example installs plus `examples/`), so every run with the container job also runs deploy-init
  (66 of 66 runs). One job gated on `deploy` runs deploy-init always and the container recipe only when
  `example-app` is reached; the merged job takes about 4 to 5 minutes (at most about 291 s in the week measured), so it
  gets a 25-minute timeout. `init-image.mjs` stages a copy of tracked files in a temp folder, and `container.mjs` runs
  its own Postgres in compose, so the two do not share state.
- **e2e / e2e-workers** each take about 4 minutes and already fill their minutes; **backup integration** has its own
  Postgres 17 service and area. Not folded.

## 3. What reads the job names
- `scripts/release/master-gates.mjs` reads only the ci run's conclusion on master, not job names.
- `scripts/ci/tested-base.mjs` reads the `Tested merge commit` step of the `changes` job: untouched.
- No required status checks: master's ruleset has only `deletion`, `non_fast_forward`, `pull_request` (checked through
  `GET /repos/SOFTURE/AI/rules/branches/master`), so renamed jobs block no merge.
- Tests: `tests/repo/ci-affected.test.ts` (gates `static`, `workflows`, `build`; gated `container`, `deploy-init`) and
  `tests/repo/ci-workflows.test.ts` (timeouts). Docs: `examples/next-app/README.md` and
  `examples/next-app/scripts/container.mjs` name the `container` job; `AGENTS.md` names "deploy init image" as a slow
  area (still true).

## 4. Keeping every gate
A failing step stops the later ones of a job, which would hide lint behind a red typecheck. Each gate step after the
first runs with `!cancelled()` and a successful install, so one run still names every red gate, as separate jobs did.
The same holds for the container recipe after a red deploy-init.
