# Plan review: deploy-report-role-unmarked

## Findings
- F1 (Warning) The `softure_report` test uses a cluster-wide role name. Decision: the test drops what the role owns
  and the role in `finally`, as the mixed-case test does.
- F2 (Suggestion) The test "leaves a role deploy did not create as it is" sets a password on an unmarked role; with
  the new refusal it is refused by the password message first. Decision: that test drops the password from its setup,
  since it checks the large object, and the new test covers the password.

## Verdict
Approved with F1 and F2 applied to phase 1.
