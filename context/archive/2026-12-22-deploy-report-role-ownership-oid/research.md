# Research: deploy-report-role-ownership-oid

## Findings
- `REPORT_ROLE_SQL` checks ownership with five `EXISTS` over `pg_namespace`, `pg_class`, `pg_proc`, `pg_type` and
  `pg_database` (current database), comparing with `report_role::regrole`.
- `regrole` input parses the text as an identifier: unquoted, it is folded to lower case, so `Report_X` resolves to
  `report_x` (or fails when that role is missing). `POSTGRES_ROLE` in `src/init/answers.ts` allows capitals.
- `pg_shdepend` (shared) records an owner dependency (deptype `o`) for every object a non-bootstrap role owns, in any
  database (dbid) and for shared objects (databases, tablespaces; dbid 0), keyed by `refclassid = 'pg_authid'` and
  `refobjid = <role oid>`.
- An owner can drop or alter its objects (e.g. a collation with CASCADE, or a whole other database).
- `GRANT USAGE ON SCHEMA` lets the role call functions there that PUBLIC may execute (the default), with the rights
  of a SECURITY DEFINER function's owner.
- Test: `tools/deploy/tests/report-role.test.ts` (real Postgres 16).

## Options
1. `pg_shdepend` owner check by OID from `pg_roles` (chosen): one query covers every kind and database.
2. Add more catalog checks: never complete, and blind to other databases.
