# Plan: ci-rerun-failed-only

## Approach
No code change. The measurement in `research.md` refutes the item's premise (about 16 rerun minutes a week, all from
external outages, every rerun already failed-jobs-only), so the change records the refuted assumption, the
before/after minutes and closes CU-5 with a saving of about 0.

## Decisions (auto)
- D1 Close CU-5 as done with no code change instead of blocking it: the measurement answers the outcome ("the tests
  that needed reruns are found and fixed", "the rule is checked where reruns are started"): there are no such tests,
  and the rule already holds everywhere reruns are started.
- D2 No retry around the macOS runner or Galaxy: a macOS job without a runner bills 0 minutes, and Galaxy already has
  its PyPI fallback (#2129). Nothing is skipped or loosened.
- D3 The roadmap's CU-5 saving (~300 min/week) is not rewritten on this branch (`cloudState: "action"`: branches do not
  edit `roadmap.md`); the handoff's `Done` line carries the measured 0 for the final re-measure of #2190.

## Phase 1: measure and record
- Automated: the rerun measurement over 2026-12-26 to 2027-01-02 (GitHub API, `ci-usage` 0.3.0 dedupe rule), result
  in `research.md`.
- Done when: the before/after minutes are on the Progress item below and `context-doctor` is green on the pull request.

## Risks and rollback
- None: documents under `context/` only. Rollback: revert the pull request.

## Progress
- [x] Phase 1: measured 2026-12-26 to 2027-01-02 (the #2187 week): 8 runs with `run_attempt > 1`, 10 re-executed jobs,
  16 minutes (macOS runner not acquired: 8 min; Galaxy HTTP 503, fixed by #2129: 8 min). Minutes a week of reruns:
  before about 16 (408 in the #2187 report, 396 of them copies fixed by #2191), after about 16: saving about 0. No
  test needed a rerun; every rerun was "Re-run failed jobs".
