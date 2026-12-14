# Plan: files-archive-tier

## Approach
- Migration `0003_add_files_tier.sql`: `tier text NOT NULL DEFAULT 'main' CHECK (tier IN ('main','archive'))`;
  schema and `StoredFile.tier`.
- `options.archive` (optional driver); `getTierStorage(config, tier)` (null for `archive` without one).
- `openFile`, `serveFile`, `removeMarkedFile` read and delete through the file's tier; an archived row with no
  archive configured is logged and kept (prune retries), and reads as not found.
- `src/server/archive.ts`: `archiveFile` / `restoreFile` = one `moveFile(to)`: live row, same tier answers as is,
  copy source → target, read the target back (head size, full SHA-256), conditional UPDATE of `tier`
  (`id`, old tier, not deleted), then delete the source copy (a failure is logged). A lost race answers the winner's
  row (another move) or `files.not_found` and removes our copy (deleted during the move).
- Codes `files.archive_not_configured`, `files.archive_failed` with English copy; exports; README §3.1, §1 table,
  §5; CHANGELOG; minor bump with `npm run release:version -- files minor`.

## Phases
1. **Tier and moves, test-first** (`tests/archive.test.ts`): new files in main; archive and restore with the reads,
   ranges and owner's view from the archive; same tier answers as is without a write; not configured; not found
   (unknown, other owner, deleted, expired); refused write, corrupted copy, wrong size, unreadable copy, missing
   bytes, failed restore keep the file where it was; leftover delete logged; lost races; delete and prune from the
   archive; an archived row with no archive configured.
2. **Docs and version.**

## Done when
- The new tests fail without the code and pass with it; the package suite, typecheck, lint and the pull request's
  CI are green; the release publishes 0.14.0.

## Progress
- [x] 1 Tier and moves: `tests/archive.test.ts` 17 tests; package suite green (`npx vitest run modules/files`), typecheck and lint green
- [x] 2 Docs and version: README §3.1, CHANGELOG 0.14.0, `release:version files minor`

## Decisions (auto)
- One flag column instead of a second key: the key is derived from the id, so it is the same in both storages.
- The health check probes the main storage only: an archive outage should not mark the app unhealthy, and reads of
  archived files fail on their own.
- No ranged reads for workers: the adopting app's workers need a path; `openFile` still serves archived files
  (ranges included) for players and links.
