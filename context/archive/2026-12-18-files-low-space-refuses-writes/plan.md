# Plan: files-low-space-refuses-writes

## Approach
- `health.lowSpace: z.enum(["refuse-writes", "unhealthy"]).default("refuse-writes")`.
- `hasStorageRoom(options, bytes)` (`src/server/storage-room.ts`): room when the driver has no `check`, the storage
  takes no write or the free size is unknown; else `freeBytes - bytes >= minFreeBytes`.
- `saveFile` checks `hasStorageRoom(options, 0)` after validation; `createUpload` checks the declared size after the
  content type; both answer `files.storage_full`.
- `checkFilesHealth` fails on low space only with `lowSpace: "unhealthy"`.

## Decisions (auto)
- D1 The new default is `refuse-writes`: an unhealthy app takes reads down with it, which no adopter wants; the old
  answer stays one option away.
- D2 Reuse `files.storage_full` (code and copy exist) instead of a new code.
- D3 The write guard runs in both modes: writing below the floor fills the disk either way.
- D4 Patch release 0.14.2: no API removed, dependents' `^0.14.1` still matches.

## Phases
1. Tests first: health under the floor (default ok, `unhealthy` fails, exact floor passes, unknown size passes); a
   refused save writes no blob and no row; a refused upload opens no session; an unwritable storage is not refused.
2. Code, README, CHANGELOG, version.

## Done when
- New tests red before and green after; files suite, typecheck, lint, build and CI green; released on npm.

## Progress
- [x] Phases 1-2: tests and code; files suite green (see PR).
- [x] Release bump: files 0.14.2 (D4).
