# Plan: jobs-dedup-key-helper

## Approach
`src/server/dedup-key.ts`: `buildDedupKey`, `hashDedupValue` (node:crypto sha256, allowed under `nodejs_compat`) and
`MAX_DEDUP_KEY_LENGTH`, which `enqueue.ts` now imports. Exported from `/server`; README section under Enqueueing,
CHANGELOG 0.1.24, version bump.

## Decisions (auto)
- D1 Readable while it fits, hashed only past 200: short keys keep their values, so no live job changes meaning.
- D2 The hashed form keeps the prefix (`<prefix>:<64 hex>`), so the admin page still shows what the job is.
- D3 Parts are hashed as their JSON array, so a number and the same digits as text, and another order, give other keys.
- D4 Prefix limited to 135 characters (room for `:` and 64 hex); empty parts and non-finite numbers throw (caller bugs).
- D6 `{ maxLength }` (default 200): a caller that prefixes the key itself (an MCP operation adds the owner, leaving 150)
  gets a key that still fits after its prefix; found while moving the adopting app's add-clips key onto the helper.
- D5 No `{prefix, parts}` form inside `enqueueJob`: one helper the caller calls keeps `enqueueJob`'s input unchanged.

## Phase 1 (TDD)
- `tests/dedup-key.test.ts`: readable form, no parts, numbers, the 200 boundary both sides, twenty uuids, same and
  reversed order, number vs text, prefix limits, empty part, non-finite numbers, `hashDedupValue`, an `enqueueJob`
  dedup with a forty-id key, a raw over-long key still refused.
- Done when: the module's suite, typecheck, ESLint on the changed files and the language gate are green.

## Risks and rollback
- New exports only; `enqueueJob` behaviour unchanged. Rollback: revert.

## Progress
- [x] Phase 1: 19 tests in `dedup-key.test.ts` (with `maxLength`); `npx vitest run modules/jobs` 32 files pass;
  `npm run typecheck` clean; ESLint on the changed files clean. `tests/repo` passes except
  `deploy-workflows.test.ts` until `ssh-keygen` was installed in this container.
