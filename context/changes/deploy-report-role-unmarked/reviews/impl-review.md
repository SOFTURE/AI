# Implementation review: deploy-report-role-unmarked

## Against the plan
- Both phases done as planned; plan-review F1 and F2 applied. One deviation: the password refusal runs after the
  write checks, so a role that can change data (the app's own) keeps the more telling message.

## Findings
- I1 (Suggestion) Adoption is limited to the default name `softure_report`; a role named with `--report-role` and
  created by an older deploy needs the one-line mark from the README. Accepted: an operator-named role may be one
  the operator manages.

## Verdict
Approve.
