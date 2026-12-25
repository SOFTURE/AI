# Research: core-content-hash-state-cache

## The canonical form today
- `foundation/core/src/memoize.ts`: `toContentKey`/`toObjectKey` build the canonical string (typed leaves, sorted keys,
  `Date` by time, `-0` apart from `0`, a `TypeError` on a function, symbol, `Map`, class instance or cycle). It is
  byte for byte the reference `toCanonical` in the issue; only the error message prefixes differ
  (`memoizeByContent: an argument holds ...` vs `contentHash: the value holds ...`).
- Users: `modules/mailing/src/server/unsubscribe-link.ts`, `modules/privacy/src/server/email-key.ts`
  (`memoizeByContent`), `tests/core-formatters-410.test.ts` checks its errors.

## Where the root entry runs
- `@softure-ai/core` root is imported by client components (`modules/auth/src/ui/*.tsx`,
  `modules/mcp-access/src/ui/token-manager.tsx`) and listed in `softure.workers` (guard `tests/repo/workers-entries`).
  `node:crypto` is allowed on Workers but a client bundle cannot resolve it, and Web Crypto's digest is asynchronous.
  So the hash is a small synchronous SHA-256 in TypeScript over the UTF-8 bytes (`TextEncoder`, available in Node,
  browsers and Workers). The canonical form never holds a lone surrogate (strings go through `JSON.stringify`, which
  escapes them), so the UTF-8 bytes equal what `createHash().update(string)` hashes.
- Cost: a 280 KB input is about 4,400 blocks; a plain TypeScript compression loop handles that in a few milliseconds.

## Shared global state
- `src/next/registry.ts` keeps the config on `globalThis` under `Symbol.for("@softure-ai/core/config")` for the same
  reason the issue gives (two server bundles, one registry). The store slot follows that pattern.

## Dependents
- 28 package manifests depend on core with `^0.2.x` ranges: the release is a patch (0.2.13).

## The #2047 seam request
- A database store must filter every read by owner and needs a day to prune. A global store sees only what the cache
  passes, so the address the cache takes is `string | { key, owner?, day? }`, passed to the store normalized.
