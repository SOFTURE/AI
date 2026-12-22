# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/backup` (@softure-ai/backup) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:13Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/backup` (@softure-ai/backup) |
| Model | claude-opus-5-5 |
| Cost | 0.7086 USD of a 15.00 USD budget |
| Tokens | input 22, output 9508, cache read 603231, cache write 79549 |
| Turns | 25 |
| Files read | 20 |
| Status | complete |
| Findings | 0 critical, 1 warning, 2 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/backup/src/server/index.ts`, `modules/backup/src/cli/run.ts` | Glob of modules/backup shows no route, page, session or password code. The package is a CLI plus a read-only server library (getLastBackup, listBackupRuns, metrics, health check). |
| oauth-flow | no surface | - | No authorize, token, redirect or client registration code in modules/backup (Glob of src/ shows only cli, offsite, server, messages and schema). |
| token-scope | traced | `modules/backup/src/offsite/config.ts`, `modules/backup/src/offsite/s3.ts`, `modules/backup/src/offsite/upload.ts`, `modules/backup/src/offsite/objects.ts` | The only tokens are the S3 write and read keys. Upload only PUTs under a validated prefix with whitelisted file names, and read keys are checked by parseObjectKey, which allows no '/' and no '..'. Both are kept separate by config.ts. There is no MCP tool and no API route. |
| webhook-verification | no surface | - | No inbound HTTP receiver in modules/backup; the only network code is the outbound S3 client in src/offsite/s3.ts. |
| command-injection | traced | `modules/backup/src/offsite/dump.ts`, `modules/backup/src/offsite/postgres.ts`, `modules/backup/src/offsite/restore.ts`, `modules/backup/src/offsite/verify.ts`, `modules/backup/src/offsite/status-sql.ts`, `modules/backup/src/offsite/record.ts`, `modules/backup/src/cli/run.ts`, `tools/deploy/src/db/connection.ts`, `tools/deploy/src/db/row-counts.ts` | pg_dump and pg_restore are spawned with argument arrays and no shell. The URL goes in as libpq env vars, and the binary comes from an operator flag or env var. CREATE and DROP DATABASE names are regex-checked first. Status SQL quotes every value with quoteLiteral, table names pass TABLE_NAME_PATTERN, and there is no SSH or sudo. |
| ssrf | traced | `modules/backup/src/offsite/s3.ts`, `modules/backup/src/offsite/config.ts`, `modules/backup/src/offsite/sigv4.ts` | The only outbound URL is BACKUP_S3_ENDPOINT from the operator's environment, which zod checks for http/https with no userinfo, query or fragment. Keys and the bucket are RFC 3986 encoded, and nothing from a third-party payload is fetched. |
| csrf | no surface | `modules/backup/src/server/index.ts` | There is no cookie-backed endpoint and no state-changing server action; the server export only reads backup.runs. |
| rate-limit | no surface | `modules/backup/src/server/index.ts` | No public endpoint. registerBackupMetrics caches the table read for 60 s, and listBackupRuns caps limit at 100. |
| secrets | traced | `modules/backup/src/offsite/config.ts`, `modules/backup/src/cli/run.ts`, `modules/backup/src/offsite/s3.ts`, `modules/backup/src/offsite/crypto.ts`, `modules/backup/src/offsite/postgres.ts`, `modules/backup/src/offsite/dump.ts` | Every error path in run.ts (record, stderr, logger, the top-level catch) goes through redactSecrets, which covers S3 keys, database URLs and their passwords. S3 errors carry only Code and Message, never headers. The identity comes from a file or stdin and argv is refused if it holds a secret key. Decrypted and encrypted files are written 0600. |
| runtime-hardening | traced | `modules/backup/examples/backup-verify.yml`, `modules/backup/migrations/0001_create_runs.sql` | The example workflow pins its actions to SHAs and the CLI to an exact version, and scopes permissions. It leaves the postgres image unpinned and installs dependencies from version ranges in the job that holds the key (two suggestions). The module ships no container or host config. |

## Critical

None.

## Warnings

### QR-d15d4f10: A future-dated object becomes the newest copy for restore and verify forever, and the age check never catches it

- Severity: warning
- Category: security
- Rule: other-security
- Location: `modules/backup/src/offsite/restore.ts:28`
- Symbol: `resolveKey`
- Problem: Attack path: someone holding the write-only token (the stolen-token case the README designs for) PUTs `<prefix>/db-29991231T235959Z.dump.age`, encrypted to the public BACKUP_AGE_RECIPIENT. resolveKey (restore.ts:27-30) passes every listed key to selectNewestKey (objects.ts:46-53), which picks the largest timestamp in the name with no upper bound. verifyBackup then computes a negative ageHours (verify.ts:66), and the check `ageHours > maxAgeHours` at line 68 passes.
- Impact: The weekly verify keeps passing on the attacker's dump, which only needs the listed tables to exist, while the real nightly copies are never checked again. A default `restore` after an incident loads the attacker's dump as a superuser instead of the real newest backup.
- Fix: In resolveKey (or selectNewestKey, given a `now`), drop keys whose takenAt is later than now plus a small clock skew, and make verify fail when ageHours is negative. Better still, have restore and verify cross-check the chosen key's sha256 against an independently recorded run.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-057fe29b | security | runtime-hardening | `modules/backup/examples/backup-verify.yml:94` | `PostgreSQL tools` | The pg_restore wrapper runs a floating postgres:17 tag that receives the decrypted production dump | The wrapper written at lines 92-95 runs `docker run --rm -i --network host … postgres:17 pg_restore`. runPgRestore (src/offsite/postgres.ts:86-101) pipes the decrypted dump into that container's stdin. The service image at line 44 also uses the same moving tag. | If the tag is ever replaced or poisoned upstream, the container sees the whole production database in plaintext, plus the scratch superuser password, with host networking. | Pin the postgres image (service and wrapper) to a digest, `postgres:17@sha256:…`, with the version in a comment, as the actions are already pinned. |
| QR-919917db | security | runtime-hardening | `modules/backup/examples/backup-verify.yml:111` | `Verify the newest off-site copy` | npx resolves the package's dependency ranges fresh in a job that holds the age private key | Line 111 runs `npx --yes --package=@softure-ai/backup@0.1.4` with BACKUP_AGE_IDENTITY and the read token in its environment. The package's dependencies (package.json: `age-encryption ^0.3.1`, `pg ^8.23.1`, `zod ^4.6.7`, `@softure-ai/deploy ^0.6.0 \|\| ^0.7.0`…) are ranges, and the package ships no npm-shrinkwrap.json, so every run installs whatever versions are newest at that moment. | A malicious new release of any dependency in those ranges runs code in the one job that holds the private key that decrypts every off-site copy. | Ship an npm-shrinkwrap.json with the published package, or have the example install from a committed lockfile (`npm ci`) instead of `npx --yes`. Also pass the identity only on stdin of the verify step, which is already done, and nowhere else. |
