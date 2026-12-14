# Plan: files-upload-failures-typed

## Approach
Catch every throw of the upload route per operation (`upload.put_chunk`, `upload.read_status`), classify it
(`ENOSPC` → 507 `files.storage_full`; client abort → 499 `files.request_aborted`; other → 500
`files.storage_failed`), answer `{ error: code }` with the route's base headers, and log once through
`files({ logger })` (default: one console line). The setup error of a security module without the bucket stays a
throw (a configuration bug, as tested today). `sendUpload` maps 507 to `files.storage_full`, never retried.

## Phases
1. Tests first (`tests/upload-route.test.ts`, `tests/client.test.ts`, `tests/module.test.ts`): ENOSPC → 507 + one
   ERROR line with operation, uploadId, chunk, cause; aborted body → 499 + one INFO line; other fault → 500 + ERROR;
   a GET status read that throws → 500 + ERROR without chunk; no signature in any line; default console logger;
   `logger` option validated; `sendUpload` on 507 answers `files.storage_full` after one request.
2. Implementation: `src/server/upload-failures.ts` (classify + log), `serve-upload.ts`, `options.ts` (`logger`),
   `contract.ts`/client codes, `messages/en.ts`.
3. Docs and version: README (upload route statuses, logger), CHANGELOG 0.13.0, package version.

## Done when
Gates green (typecheck, lint, the files tests), the new tests red before phase 2, CHANGELOG and README say it.

## Progress
- [x] 1 Tests (17 new: 14 in `tests/upload-route.test.ts`, all red on the old route; `sendUpload` 507 in
  `tests/client.test.ts`; logger option and console logger in `tests/module.test.ts`)
- [x] 2 Implementation (`src/logger.ts`, `src/server/upload-failures.ts`, `serve-upload.ts`, `options.ts`,
  `contract.ts`, `client/send-upload.ts`, `messages/en.ts`; 345 of 345 files tests; `upload-failures.ts` and
  `logger.ts` 100 % branches)
- [x] 3 Docs and version (README options table, wire protocol and "Faults", `sendUpload` codes; CHANGELOG 0.13.0;
  package.json and module.json 0.13.0; typecheck, ESLint, language gate, `tests/repo/packages.test.ts` clean)
