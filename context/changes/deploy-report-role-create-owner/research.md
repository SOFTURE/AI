# Research: deploy-report-role-create-owner

## Findings
- `REPORT_ROLE_SQL` raises "the report role % can change data" for role attributes, any membership, and privileges but
  SELECT on tables, columns and sequences. CREATE is not looked at.
- `has_schema_privilege(role, oid, 'CREATE')` and `has_database_privilege(role, db, 'CREATE')` include grants to
  PUBLIC. On Postgres 15+ `public` is owned by `pg_database_owner` and PUBLIC has USAGE only; on 13/14 PUBLIC also has
  CREATE, which `REVOKE CREATE ON SCHEMA public FROM PUBLIC` takes back (the Postgres 15 default).
- Ownership: owners hold every privilege on their objects; catalogs `pg_namespace.nspowner`, `pg_class.relowner`,
  `pg_proc.proowner`, `pg_type.typowner`, `pg_database.datdba`.
- The role the script creates owns nothing and is granted no CREATE.
- Tests: `tools/deploy/tests/report-role.test.ts` (real Postgres 16; `GRANT CREATE ON SCHEMA public TO PUBLIC`
  reproduces the 13/14 default).

## Options
1. Refuse with a message naming the REVOKE (chosen): the owner decides about the app's grants.
2. Revoke PUBLIC's CREATE automatically: changes the app's database security without the owner's word; rejected.
