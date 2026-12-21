# Plan: files-picked-item-progress

## Approach
Wrap the response body in a counting `TransformStream` when `onProgress` is given; read `content-length` once.

## Phase 1: progress callback (TDD)
- `photos-picker-save.ts`: `PickedItemProgress`, `onProgress` on the input, `readContentLength`, `countBody`.
- Export the type from `server/index.ts`; README line; CHANGELOG 0.14.4; version bump.
- Done when: a test hears both chunks with the announced length, null for a missing, non-numeric or unsafe length,
  and a throwing listener rejects the save with its error and leaves no file row.

## Progress
- [x] Phase 1: progress callback (tests in `modules/files/tests/photos-picker.test.ts`, 30 passed)
