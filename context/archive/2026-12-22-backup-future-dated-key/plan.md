# Plan: backup-future-dated-key

## Approach
One phase, tests first: a unit test for `selectNewestKey` with `notAfter`, and tests against the fake S3 store the
upload tests use, for `resolveKey`, `fetchBackup` and `verifyBackup` with a future-dated key next to a real one.

## Phases
### Phase 1: the newest copy is never dated in the future
- Tests first (`tests/objects.test.ts`, `tests/newest-key.test.ts` with a stubbed S3 listing): a future-dated key is
  skipped by `selectNewestKey(..., notAfter)` and by `resolveKey`; a key within the skew is kept; an explicitly named
  future key is still resolved; `verifyBackup` and `fetchBackup` go on to read the real newest key, not the future one.
- `objects.ts`, `restore.ts`, `verify.ts`; CHANGELOG 0.1.5, `package.json`, lockfile version, `examples/backup-verify.yml` pin.
- Done when: the backup tests, the repository tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the newest copy is never dated in the future (2393100; tests first, 6 red then green: backup tests 55 passed, tests/repo passed, typecheck and lint green locally)
