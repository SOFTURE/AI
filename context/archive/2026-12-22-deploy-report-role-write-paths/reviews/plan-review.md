# Plan review: deploy-report-role-write-paths

## Findings
- F1 (Warning) The earlier test "refuses a named role that owns a large object" contradicts the clean-up. Decision:
  replace that row with a test that a report's large object is removed and the next report runs; ownership of other
  kinds stays refused (collation, function, type, database tests remain).
- F2 (Warning) Parameter grants and `DROP ROLE`: a role named in `pg_parameter_acl` cannot be dropped. Decision: the
  tests revoke the grant in `finally`.
- F3 (Suggestion) `pg_user_mappings` is readable by the superuser that runs the step; no extra privilege needed.

## Verdict
Approved with F1 and F2 applied to phase 1.
