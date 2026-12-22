# Research: deploy-report-role-unmarked

## Today (0.7.24)
- The first DO block returns early for a role without the comment mark, so an unmarked role keeps any password.
- The `lo_compat_privileges` check matches only `on`, `true`, `yes`, `1`; Postgres' boolean parser also takes unique
  prefixes (`t`, `tr`, `y`, `ye`, `of`, `f`, `n`, ...), stored literally by `ALTER DATABASE/ROLE ... SET`.
  `pg_file_settings` lists every line, `applied` tells which one is in effect.

## Options
1. Refuse an unmarked role whose `pg_authid.rolpassword` is set, with its own message naming the two ways out
   (mark it with the comment, or drop it so deploy creates it again). Adopt the default role `softure_report` when it
   has no password, owns nothing and has no role settings (the shape older deploys created). Count a value as on
   unless it is a prefix of `off`, `false`, `no` or `0`. Recommended.
2. Mark every unmarked role: also adopts roles an operator named and owns, which round 7 ruled out.
