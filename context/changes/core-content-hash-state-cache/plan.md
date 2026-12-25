# Plan: core-content-hash-state-cache

## Approach
- `src/content-key.ts`: the canonical form moved out of `memoize.ts`, `toContentKey(value, subject)` where `subject`
  starts every error message (`memoizeByContent: an argument`, `contentHash: the value`).
- `src/sha256.ts` (internal): synchronous SHA-256 over a string's UTF-8 bytes, hex digest.
- `src/content-hash.ts`: `contentHash(value) = sha256Hex(toContentKey(value, "contentHash: the value"))`.
- `src/state-cache.ts`: `createStateCache(options)`, `setStateCacheStore(store | null)`, `getStateCacheStore()`, types
  `StateAddress`, `StateCacheStore`, `StateCacheOptions`, `StateCache`.
  - `cache.getParts(state, { name: () => compute })` returns `{ name: value }`; `cache.getPart(state, name, compute)`
    one part; `cache.clear()`.
  - In memory: `Map<identity, Map<part, Promise>>` in LRU order, identity = owner + key. Parts per state LRU, capped.
  - Missing parts: one deferred promise per part set at once (so concurrent requests share it); with a store, one
    `read(address, missing)`; a part in the answer (`has`, so `null` counts) is a hit, the rest are computed; once all
    settle, one `write(address, computed fulfilled entries)` when there is any. A rejected part is dropped.
  - Store failures do not fail a request: a failed read counts as all misses, a failed write keeps the memory entries;
    both go to `onStoreError(error, { operation, state })`, default `console.error` with the operation and key.
  - Store: `options.store` when given (`null` turns the second level off), else the one on `globalThis` under
    `Symbol.for("@softure-ai/core/state-cache-store")`, read on every request (installed later still counts).
- Exports, README section, CHANGELOG under Unreleased.

## Decisions (auto)
- D1 Pure TypeScript SHA-256, not `node:crypto` or Web Crypto: the root entry runs in client bundles and the API is
  synchronous (research). Tested equal to `node:crypto` on many inputs.
- D2 `memoizeByContent` keeps the canonical string as its key (no hashing): its behaviour and cost stay as they are.
- D3 The state address carries `owner` and `day` (request from #2047); memory identity is owner + key.
- D4 Store errors are reported, not thrown: the second level is a cache, a page must not fail because it is down.

## Phase 1 (red tests first)
- `tests/content-hash-2046.test.ts`: equal content built apart, key order, `1`/`"1"`/`true`/`null`/`undefined`/`NaN`/
  `-0`/`0` distinct, unsupported values throw, `contentHash` equals `node:crypto` SHA-256 of the canonical form
  (reference implementation inline), block-boundary and non-ASCII strings.
- `tests/state-cache-2046.test.ts`: in-flight sharing, rejection dropped, store hit not computed (`null` hit), one
  read and one write per request, store failures reported, LRU of states and of parts, owners kept apart, the global
  store, the work guard over a sequence of readers, option validation.
- Done when: core suite, mailing and privacy suites, typecheck, lint (+ language), build green.

## Risks and rollback
- A hash that differs from the reference: covered by the `node:crypto` comparison. Rollback: revert the PR.

## Progress
- [x] Phase 1 (2950e93): red first (both test files failed: no `contentHash`, no `createStateCache`), then green.
  core suite 629 passed (43 new); mailing, privacy and repository tests green (`deploy-workflows` after installing
  `openssh-client` in the container); typecheck clean, ESLint on `foundation/core` clean, language gate clean,
  `npm run build -w @softure-ai/core` clean. `contentHash` equals `node:crypto` SHA-256 of the reference canonical form
  on 14 samples (block boundaries, multi-byte, lone surrogate). Cost on a 218 KB canonical form: canonical 4.4 ms +
  SHA-256 1.4 ms (`node:crypto` 0.13 ms).
