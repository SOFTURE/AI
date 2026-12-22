# Research: deploy-report-role-write-check

## Findings
- `prepare_report_role` (heredoc `REPORT_ROLE_SQL`) refuses: rolsuper, rolcreaterole, rolcreatedb, rolreplication,
  rolbypassrls; MEMBER of pg_write_all_data, pg_read_server_files, pg_write_server_files, pg_execute_server_program;
  `has_table_privilege(role, rel, 'INSERT, UPDATE, DELETE, TRUNCATE')` on user relations.
- `has_table_privilege` follows inherited memberships only; a NOINHERIT member can `SET ROLE` to the granting role.
  `pg_auth_members` lists every membership.
- Column-level grants are not seen by `has_table_privilege(..., 'INSERT')` when the table-level grant is absent;
  `has_any_column_privilege(role, rel, 'INSERT, UPDATE, REFERENCES')` sees them.
- TRIGGER lets a role create triggers (which run as the table owner's writes for others); REFERENCES lets it create
  foreign keys that block writes; MAINTAIN (Postgres 17+) allows VACUUM/ANALYZE/REFRESH/CLUSTER/REINDEX/LOCK.
  `has_table_privilege` raises on an unknown privilege name, so MAINTAIN needs a version guard.
- Sequences: UPDATE or USAGE allow `nextval`/`setval`; the role is granted SELECT only.
- Test: `tools/deploy/tests/report-role.test.ts` (real Postgres from `SOFTURE_TEST_POSTGRES_URL`, CI service 16).

## Options
1. Refuse any membership and any privilege but SELECT on tables, columns and sequences (chosen): the role the script
   creates never has them, and a named role must be read-only by every grant path.
2. Check only memberships of roles that write: needs a recursive walk of every granted role's privileges; option 1 is
   simpler and stricter.
