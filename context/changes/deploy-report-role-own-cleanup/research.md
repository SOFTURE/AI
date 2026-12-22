# Research: deploy-report-role-own-cleanup

## Today (0.7.23)
- One DO block: create the role when missing; `ALTER ROLE ... PASSWORD NULL`, `RESET ALL` per `pg_db_role_setting`
  row, `lo_unlink` of the role's large objects; then the checks and grants. psql runs the heredoc without
  `--single-transaction`, so each top-level statement commits on its own, but a refusal inside the one DO block rolls
  the clean-up back.

## Findings
- Marking: `COMMENT ON ROLE` needs CREATEROLE (with ADMIN OPTION on 16) or superuser, which the report role never
  has, so a comment set at creation (`shobj_description(oid, 'pg_authid')`) marks a role deploy created. Roles created
  by 0.7.19 to 0.7.23 have no mark and get no clean-up (they are refused as before when they own something).
- Splitting the SQL into two DO blocks (clean-up, then checks and grants) commits the clean-up before a refusal.
  The test helper sends the whole heredoc in one simple query, which the server runs in one implicit transaction;
  it has to send the blocks one by one, as psql does.
- Default privileges: `ALTER DEFAULT PRIVILEGES` by the role itself leaves `pg_default_acl` rows with
  `defaclrole` = the role, recorded in `pg_shdepend` as owner, so the ownership check refuses with a generic message.
- `lo_compat_privileges`: a report session gets it from the server configuration (`pg_file_settings`, including
  `ALTER SYSTEM`) and `pg_db_role_setting` rows for (any or this database, any or the report role). The report role
  cannot set it itself (superuser-only, a parameter grant is refused).
- `NOTIFY` / `pg_notify` need no privilege; a report may send notifications to listeners of the app.

## Options
1. Mark at creation, clean up only a marked role in its own committed block; name default privileges in their own
   refusal; refuse `lo_compat_privileges` on in any source a report session reads. Recommended.
2. Drop the clean-up and only refuse: reports after a report that made a large object fail until an operator acts.
