# Plan review: ci-master-runs-complete

Verdict: approved.

- Safety: release verification is unchanged; only the cancellation of master runs goes away.
- Scope: one expression in `ci.yml` and its repository test; pull request behaviour is kept and still pinned.
- Cost: a few more master runs a week, each shorter than one release that repeats the gates.
- Testability: the group expression is pinned by a repository test written first; actionlint checks the syntax.
