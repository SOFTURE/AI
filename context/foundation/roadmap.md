---
project: "SOFTURE AI"
roadmap: ci-usage
version: 1
status: ready
prd_version: 1
created: 2027-01-02
updated: 2027-01-02
trigger: "the owner's word (issue #2187: the savings are ordered project by project, by priority)"
started: "2027-01-02, the owner's word in issue #2190"
ci_estimate: "205-340 min; $0.00-0.00; 5 items x median 54 min (41-68) from 8 merged items; 2027-01-02"
---

# Roadmap ci-usage: the same CI safety for about a third fewer Actions minutes

> Main roadmap since 2027-01-02: the owner started it with cockpit issue #2190 (promoted from the queued
> `roadmaps/roadmap-ci-usage.md`, opened by the measurement of issue #2187, change `ci-usage-plan-2187`). One item =
> one change = one thread; GitHub Issues keep driving the other work next to it.
> Limits from #2190: no test before the merge, no gate before a deploy and no security scan is lost; an item that
> needs the owner goes to the COCKPIT inbox with a recommendation while the rest goes on; no release and no
> production deploy. At the end: measure again with the same `ci-usage` workflow, lower the limit of
> `ci-usage-check.yml` to the new level, archive the roadmap and close #2190.
>
> Run-wide orders, read by orchestrators (not parsed):
> - Push main branch: after every merge, through the pull request (`autonomy.merge: "pr"`).
> - Archive roadmap: at the end.
> - Parallelism: CU-3, CU-4 and CU-5 run in parallel with CU-1; CU-2 waits for CU-1.
> - Release: none. The items change workflows and CI scripts only, no published package.
> - Owner at the keyboard: CU-3 (turning CodeQL default setup off in the repository settings).
> - Measure: each item records the minutes a week of its workflows before and after, from the weekly
>   `ci-usage` report and `ci-usage-check.yml`.

## At a glance

| ID | Change | Outcome | Depends on | Mode | Status |
| --- | --- | --- | --- | --- | --- |
| **CU-1** | `ci-master-reuse-tested-tree` | a push to master does not test again what its pull request already tested | — | autonomous | done |
| **CU-2** | `e2e-themes-reuse-tested-tree` | e2e and themes reuse the pull request's green result on master the same way | CU-1 | autonomous | done |
| **CU-3** | `codeql-advanced-setup` | CodeQL analyses only what changed in code, with a weekly full scan | — | owner | done_code (2027-01-02; waiting: owner switches CodeQL from default setup to codeql.yml) |
| **CU-4** | `ci-fold-small-jobs` | the one-minute jobs of ci and e2e run inside the jobs that already start | — | autonomous | done |
| **CU-5** | `ci-rerun-failed-only` | a red run is rerun job by job and the tests that needed reruns are fixed | — | autonomous | done |

## Order

**Optimising for:** minutes a week, without losing a test before the merge, a green master before a release, the
deploy checks or security coverage (owner, issue #2187).
**Baseline:** about 7,302 minutes a week (2026-12-26 to 2027-01-02, all GitHub-hosted `ubuntu-latest`, 0
Ubicloud). The first measurement said 7,698; issue #2191 (PR #2193) found 396 minutes of jobs that four `ci` reruns
copied from the earlier attempt and counted twice, research in [`archive/2027-01-02-ci-usage-plan-2187/research.md`](../archive/2027-01-02-ci-usage-plan-2187/research.md).
**Estimate after the roadmap:** about 4,650 to 4,950 minutes a week at today's volume (2,350 to 2,650 saved, about a third): CU-5's share is
uncertain, since the copied jobs of #2191 were part of its 408 rerun minutes.

| ID | Saves (min/week, estimate) | Risk: what must not be lost |
| --- | --- | --- |
| CU-1 | ~1,400 (master pushes: 2,456) | master's ci stays the release gate (PR #1461): only an identical tree reuses a result |
| CU-2 | ~450 (master e2e 528, themes 214) | the e2e and visual checks of the exact merged tree |
| CU-3 | ~300 (CodeQL 773) | security coverage: every code change is still analysed before the merge |
| CU-4 | ~200 (1,128 one-minute jobs) | actionlint and the build still gate every pull request |
| CU-5 | ~300 (reruns 408) | a failing test is never skipped or loosened to get green |

CU-1 comes first: master pushes are the largest block (42 % of the minutes). CU-2 reuses its mechanism. CU-3, CU-4
and CU-5 touch other files and run next to it.

Left out on purpose: fewer test shards (same minutes, longer wait), dropping master runs (the release gate needs
them), merging the release publish jobs (each keeps only its own token), a larger or cheaper runner (public
repository: standard GitHub runners cost nothing, Ubicloud would cost money).

## Items

### CU-1: A push to master does not test again what its pull request tested
- **Change ID:** `ci-master-reuse-tested-tree`
- **Status:** done
- **Input:** context/changes/ci-master-reuse-tested-tree/change.md
- **Outcome:** when the tree of a master push equals the tree of a merge commit whose pull-request ci run was green,
  the master run ends green at once and names that run; any other push runs only the areas and tests the push
  reaches (as a pull request does), and one full run a day keeps the whole suite on master.
- **Prerequisites:** —
- **Touches (estimate):** `.github/workflows/ci.yml`, `scripts/ci/affected.mjs`, `tests/repo/ci-workflows.test.ts`,
- **CI estimate:** 54 min (41-68), $0.00
  `tests/repo/ci-affected.test.ts`.
- **Saves:** ~1,400 minutes a week (master ci is 2,456 minutes, 48 a run).
- **Risk:** the release gate reads master's ci conclusion: a reused result must belong to the identical tree; when
  in doubt the push runs everything.

### CU-2: e2e and themes reuse the pull request's result on master
- **Change ID:** `e2e-themes-reuse-tested-tree`
- **Status:** done
- **Input:** context/changes/e2e-themes-reuse-tested-tree/change.md
- **Outcome:** e2e.yml and themes.yml end green at once on a master push whose tree a green pull-request run already
  tested, with the mechanism of CU-1.
- **Prerequisites:** CU-1.
- **Touches (estimate):** `.github/workflows/e2e.yml`, `.github/workflows/themes.yml`, `tests/repo/ci-workflows.test.ts`.
- **CI estimate:** 54 min (41-68), $0.00
- **Saves:** ~450 minutes a week (master e2e 528, master themes 214).
- **Risk:** the same as CU-1; the visual baselines stay checked on every pull request.

### CU-3: CodeQL analyses what changed, with a weekly full scan
- **Change ID:** `codeql-advanced-setup`
- **Status:** done_code (2027-01-02; waiting: owner switches CodeQL from default setup to codeql.yml)
- **Input:** context/changes/codeql-advanced-setup/change.md
- **Outcome:** a `codeql.yml` (advanced setup) replaces the default setup: JavaScript/TypeScript on pull requests
  and master pushes that change code (not `context/`, `docs/` or Markdown), Python and Actions only when their files
  change, all three every week.
- **Prerequisites:** the owner turns CodeQL default setup off in Settings → Code security once the workflow is
  merged (two setups cannot run together).
- **Touches (estimate):** `.github/workflows/codeql.yml`, `tests/repo/ci-workflows.test.ts`.
- **CI estimate:** 54 min (41-68), $0.00
- **Saves:** ~300 minutes a week (CodeQL is 773 minutes, 113 runs).
- **Risk:** security coverage: every code change is still analysed before its merge; the weekly run catches new
  queries.

### CU-4: The one-minute jobs run inside the jobs that already start
- **Change ID:** `ci-fold-small-jobs`
- **Status:** done
- **Input:** context/changes/ci-fold-small-jobs/change.md
- **Outcome:** actionlint and the package build run as steps of the static job of ci.yml, and the small setup jobs
  of ci and e2e are merged where one runner can do both, so fewer jobs each bill a whole minute.
- **Prerequisites:** —
- **Touches (estimate):** `.github/workflows/ci.yml`, `.github/workflows/e2e.yml`, `tests/repo/ci-workflows.test.ts`.
- **CI estimate:** 54 min (41-68), $0.00
- **Saves:** ~200 minutes a week (1,128 jobs a week bill the one-minute minimum).
- **Risk:** actionlint and the build still gate every pull request; the static job must stay within its timeout.

### CU-5: A red run is rerun job by job, and the flaky tests are fixed
- **Change ID:** `ci-rerun-failed-only`
- **Status:** done
- **Input:** context/changes/ci-rerun-failed-only/change.md
- **Outcome:** the tests and film jobs that needed reruns in the measured weeks are found and fixed, and the agents'
  rule to rerun only the failed jobs is checked where reruns are started.
- **Prerequisites:** —
- **Touches (estimate):** the failing tests (found from the runs with `run_attempt > 1`), agent instructions.
- **CI estimate:** 54 min (41-68), $0.00
- **Saves:** ~300 minutes a week (408 minutes were second attempts; 8 ci runs reran every job).
  Issue #2191 showed that 396 of those minutes were jobs copied from the first attempt, not run again: the item's
  research measures the real rerun minutes with the corrected report first.
- **Risk:** a failing test is never skipped, quarantined or loosened to get green.

## Owner decisions and checks

None open. The owner started the roadmap on 2027-01-02 (issue #2190). CU-3's step (turning CodeQL default setup off)
reaches the COCKPIT inbox from its thread once its workflow is merged.
- [ ] **CU-3**: owner step: Przełącz CodeQL z konfiguracji domyślnej na codeql.yml
  - why: Dopóki działa konfiguracja domyślna, GitHub odrzuca wyniki codeql.yml, więc nowy workflow czeka wyłączony, a CodeQL dalej zużywa około 1 067 minut tygodniowo zamiast około 510.
  - steps:
    1. Settings → Code security → CodeQL analysis → menu „⋯” przy „Default setup” → Disable CodeQL (najpierw to, potem zmienna).
    2. Settings → Secrets and variables → Actions → zakładka Variables → New repository variable: nazwa `CODEQL_ADVANCED_SETUP`, wartość `true`.
    3. Actions → CodeQL → Run workflow na `master` (pełny skan trzech języków od razu po przełączeniu).
  - done: projekt sprawdza, że konfiguracja domyślna jest wyłączona, a pełny skan i następny pull request są zielone, potem zamyka CU-3.
  - no: zostaje konfiguracja domyślna, codeql.yml pozostaje wyłączony, CU-3 jest porzucone bez oszczędności.
  - later: CU-3 przechodzi do późniejszej roadmapy, codeql.yml czeka wyłączony.
  - refs: `.github/workflows/codeql.yml`; `context/archive/2027-01-02-codeql-advanced-setup/research.md`
  - origin: archive/2027-01-02-codeql-advanced-setup/change.md

## Done
- **CU-5** `ci-rerun-failed-only`: measured reruns at about 16 min/week (408 in #2187 were 396 min of copies, #2191); no flaky test, every rerun already failed-jobs-only; saving about 0, premise refuted.; archived in `archive/2027-01-02-ci-rerun-failed-only/`
- **CU-3** `codeql-advanced-setup`: CodeQL advanced setup (codeql.yml) analyses only the changed languages, a weekly full scan; waits for the owner's switch; archived in `archive/2027-01-02-codeql-advanced-setup/`
- **CU-1** `ci-master-reuse-tested-tree`: master ci reuses the pull request's green run of the identical tree, tests only its reach since the newest green master commit otherwise, and runs everything once a day.; archived in `archive/2027-01-02-ci-master-reuse-tested-tree/`
- **CU-2** `e2e-themes-reuse-tested-tree`: e2e.yml and themes.yml reuse the pull request's green run on master when it tested the same files the workflow reads, with CU-1's mechanism.; archived in `archive/2027-01-02-e2e-themes-reuse-tested-tree/`
- **CU-4** `ci-fold-small-jobs`: actionlint and the build run in ci.yml's static job, and the deploy init image and the container recipe share one e2e job, about 210 billed minutes a week fewer (measured at the next check).; archived in `archive/2027-01-02-ci-fold-small-jobs/`
