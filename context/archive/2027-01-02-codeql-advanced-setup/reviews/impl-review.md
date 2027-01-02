# Implementation review: codeql-advanced-setup

Verdict: approve.

- Scope: one new workflow, one new script, one listing module moved out of `affected.mjs` (behaviour unchanged, its
  tests untouched and green), one test file. No package, release, deploy or other workflow changes (issue #2190).
- Safety of the skip: a language is skipped only when the change has none of its files; a dispatch, the schedule, a
  first push, a list the API cut short, a failed listing and a change of the CodeQL workflow or its scripts analyse
  all three languages. Tested.
- Rollout: every job behind `vars.CODEQL_ADVANCED_SETUP == 'true'`; unset, both jobs are skipped, so this merge
  changes nothing while default setup runs (no red, no gap). The owner step orders the clicks (default setup off,
  then the variable, then a dispatch).
- Workflow hygiene: `permissions: {}` at the top; `pull-requests: read` only for the listing job,
  `security-events: write` only for the analysing job; checkouts without persisted credentials, sparse for the
  listing job; actions pinned by SHA with their release; every job has a timeout; nothing interpolated into `run`;
  the PR run is cancelled by a newer push, master keeps one run per commit.
- Category `/language:<language>` matches default setup's, so alerts carry over; not readable from the session, so
  the thread checks it after the switch.
- Gates: typecheck, ESLint, the language gate, the whole `tests/repo`, actionlint.
