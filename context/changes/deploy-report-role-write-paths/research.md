# Research: deploy-report-role-write-paths

## Today (0.7.22)
- `prepare_report_role` runs one DO block as the superuser: creates the role, refuses role attributes, memberships,
  table/column/sequence write privileges, ownership (`pg_shdepend`), CREATE on schemas and on the database, then
  grants CONNECT, USAGE and SELECT.
- A report runs `--single-transaction` with `default_transaction_read_only=on`, but its SQL may end the transaction
  and open a read-write one (covered by a test); privileges, not the read-only default, are the guard.

## Gaps
- Large objects: `pg_largeobject_metadata.lomacl` may grant UPDATE to the role or PUBLIC (0); `aclexplode` reads it
  on every supported version (`has_largeobject_privilege` only exists from Postgres 17).
- `lo_compat_privileges = on` turns off large object privilege checks for every role.
- Postgres 15+: `pg_parameter_acl.paracl` may grant SET or ALTER SYSTEM to the role or PUBLIC. The catalog does not
  exist before 15, so the query must run through EXECUTE behind a version check.
- Foreign data: USAGE on a server (`has_server_privilege`) or wrapper (`has_foreign_data_wrapper_privilege`), or a
  user mapping for the role or PUBLIC (`pg_user_mappings.umuser` 0 = PUBLIC), lets a report reach another database
  with stored credentials.
- A report may `lo_create` (in a read-write transaction it opens): the role then owns a large object and the ownership
  check refuses every later report.
- A report may `ALTER ROLE` itself: a password (a login path outside deploy.sh) or role settings
  (`pg_db_role_setting`, database 0 = all databases).

## Options
1. Clean up first (password NULL, RESET ALL per `pg_db_role_setting` row, `lo_unlink` of the role's large objects),
   then refuse the remaining grants. Recommended: reports keep working and nothing the role may only have got from a
   report survives.
2. Only refuse, and describe the manual clean-up: every report after one that made a large object fails until an
   operator acts.
