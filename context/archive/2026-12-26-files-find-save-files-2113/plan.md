# Plan: files-find-save-files-2113

## Approach
In `src/server/files.ts` and `src/server/save.ts`, exported from `@softure-ai/files/server`:
- `findFiles(ctx, ids, options?): Promise<Map<string, StoredFile>>`: drops ids that are not uuids and repeats; no id
  left sends nothing; otherwise one select by `id in (...)`, `isLive(now)` and the optional `ownerId`. More than
  `MAX_FIND_FILES` (1,000) ids throws a `RangeError` (a caller bug, the statement must stay bounded).
- `saveFiles(ctx, inputs): Promise<SaveFilesResult>` (`Ok<StoredFile[]> | Err<FilesSaveErrorCode>`):
  1. Every input checked first (fields, expiry, one owner for all, at most `MAX_SAVE_FILES` = 100, the Workers path
     rule); an empty list answers `ok([])` with no statement.
  2. Storage floor, then one quota read before streaming; each body streams in order under a cap of
     `min(maxFileBytes, remaining quota - bytes already written by the batch)`.
  3. One transaction: one advisory lock, one dedupe read for all hashes (with `dedupe`), one quota read (with a quota)
     against the total of the files that are new, one multi-row insert. In-batch copies of the same content answer the
     first one's row with dedupe on.
  4. Any refusal or failure deletes every blob the batch wrote; duplicates' blobs are deleted after the commit.
- `saveFile` shares the meter, validation and blob cleanup; its behaviour stays.
- README (§1 and the save section), CHANGELOG `## 0.14.5`, version bump in the same PR (package, module.json,
  src/index.ts, lockfile).

## Decisions (auto)
- D1 Patch 0.14.5: crawler depends on `^0.14.1`, a minor would leave its range.
- D2 One owner per batch (the issue says "several files of one owner"); mixed owners answer `files.invalid_input`.
- D3 Bodies stream one after another, not in parallel: memory stays one chunk at a time and the cap stays exact.
- D4 Bounded batches (`MAX_FIND_FILES` 1,000, `MAX_SAVE_FILES` 100), thrown as `RangeError` like `MAX_ENQUEUE_BATCH`.
- D5 Duplicate found in storage: the oldest live row with that hash answers (deterministic, `saveFile` takes any).

## Phase 1
- Red first: `tests/batch.test.ts` on PGlite: `findFiles` returns the live files by id with the owner filter and
  answers no entry for missing, deleted, expired, non-uuid ids; `countStatements` 1 for 3 and 1,000 ids, 0 for none;
  `saveFiles` stores files in order, refuses the whole batch on an invalid input, an owner mix, a too-large file, a
  quota passed by the total (nothing stored, no blob left), dedupes against stored and in-batch copies, and
  `countStatements` stays fixed for 1, 3 and 20 files (at most 4 with quota and dedupe).
- Implement, export, README, CHANGELOG, version bump.
- Done when: files tests, typecheck, lint, language gate and files build green.

## Risks and rollback
- A large batch holds the owner's advisory lock a little longer than one save; bounded by `MAX_SAVE_FILES`.
  Rollback: revert the PR.

## Progress
- [x] Phase 1 (b507a04): red first (`findFiles`/`saveFiles` did not exist, 18 failed), then green.
  `tests/batch.test.ts` 18 passed on PGlite: `findFiles` answers the live files by id like `findFile` (deleted,
  expired, unknown, non-uuid and another owner's ids have no entry), `countStatements` 1 for 3 and 1,000 ids, 0 for
  none; `saveFiles` keeps input order, refuses the whole batch (invalid input, mixed owners, too large, quota total,
  storage floor) with no row and no blob left, cleans up after a failing body and a failing insert, dedupes stored and
  in-batch copies, and sends 2 statements for 1, 3 and 20 files (5 with quota and dedupe for 1, 3 and 100).
  files suite 390 passed; tests/repo green; typecheck, ESLint, language gate clean; `npm run build` green.
