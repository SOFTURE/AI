# Implementation review: deploy-report-role-own-cleanup

## Against the plan
- Both phases done as planned; plan-review F1 applied (the helper splits on a `$$;` line).

## Findings
- I1 (Suggestion) Roles created by 0.7.19 to 0.7.23 carry no mark and get no clean-up. Accepted and stated in the
  CHANGELOG: such a role is refused as before when it owns something; an operator can mark it with the same comment.
- I2 (Suggestion) `pg_file_settings` shows every configuration line, also one a later line overrides; a
  `lo_compat_privileges = on` line anywhere refuses. Accepted: errs on the side of refusing.

## Verdict
Approve.
