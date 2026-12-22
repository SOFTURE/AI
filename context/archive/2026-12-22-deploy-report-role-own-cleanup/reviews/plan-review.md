# Plan review: deploy-report-role-own-cleanup

## Findings
- F1 (Warning) Splitting the heredoc on statement ends must not split inside a dollar-quoted body. Decision: the
  helper splits on a line that is exactly `$$;`, which only ends a DO block in this heredoc.
- F2 (Suggestion) Test cleanup: the superuser's per-database role setting goes away with the test database.

## Verdict
Approved with F1 applied to phase 1.
