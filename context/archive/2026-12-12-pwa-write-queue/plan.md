# Plan: pwa-write-queue

## Approach
`write-queue.ts` in `@softure-ai/pwa/react`, framework free:
- `getWriteQueueKey(name)` → `<name>:pwa-write-queue` (lowercase letters, digits and dashes, like the install offer's
  app id); the app registers it with `registerDeviceData({ storageKeys })` for sign-out.
- An entry is a discriminated union: `{ status: "pending", id, payload, createdAt }` or
  `{ status: "refused", id, payload, createdAt, reason }`; `id` is the idempotency key (`crypto.randomUUID()`).
- `send(entry)` is the app's and answers `{ status: "sent" } | { status: "refused", reason } |
  { status: "network_error" }`; a thrown or rejected `send` counts as `network_error`.
- `createWriteQueue({ name, send, storage, locks, events, isOnline, createId, now, maxEntries })`:
  `enqueue(payload)` → `{ status: "queued", entry } | { status: "full" }` (`maxEntries`, default 100);
  `flush()` sends the pending entries one at a time under the Web Lock `<key>` (waiting for another tab's run),
  re-reading the stored queue before each entry, removing an entry only after `sent`, marking it refused on `refused`,
  stopping at the first network failure or when offline; concurrent `flush()` calls in a tab share one run plus at
  most one follow-up run; `retry(id)` turns a refused entry pending and flushes; `drop(id)` removes an entry;
  `subscribe`/`getSnapshot` (`{ pending, refused, isSending, storage: "device" | "memory" }`) for
  `useSyncExternalStore`; `stop()` removes the `storage` listener.
- Storage failure: a throwing `localStorage` getter, `getItem` or `setItem` moves the queue to memory for the rest of
  the page's life, keeping the entries it had; unreadable stored JSON or malformed entries are skipped, never thrown.
- `useWriteQueue({ name, send, maxEntries })`: one queue per hook (the latest `send` through a ref), flushes on mount
  and whenever `useIsOnline()` turns true; its `enqueue` flushes right away when online.

## Phases
1. **Core, test-first** (`tests/write-queue.test.ts`): enqueue offline keeps, does not send; online flush sends once
   and removes; two queues over one storage with a fake lock manager flushing together send each entry once; an entry
   enqueued during a run is sent in the same run; refused kept and never re-sent by flush, `retry` sends it, `drop`
   removes it; `network_error` and a throwing send keep the entry and stop; offline flush sends nothing; a throwing
   storage getter, `setItem` and `getItem` fall back to memory without throwing and keep entries; corrupt JSON reads as
   empty; `maxEntries` answers `full`; a `storage` event for the key updates the snapshot, another key does not; no
   lock manager still sends once; the key function rejects a bad name.
2. **Hook** (`tests/use-write-queue.test.tsx`, happy-dom): sends on mount when online; an `online` event sends what was
   queued offline; `enqueue` while online sends; renders pending and refused.
3. **Docs and version.** README (§1, §10, §11, §12), CHANGELOG `0.11.0`, version in package.json, module.json, lockfile.

## Done when
- The new tests pass; the pwa suite, typecheck, ESLint and the language gate are green; CI on the pull request green.

## Progress
- [x] 1 Core with tests (6c6e8d3): `tests/write-queue.test.ts`, 19 tests; the two-tab test fails without the lock (checked by removing it)
- [x] 2 Hook with tests (a2605fc): `tests/use-write-queue.test.tsx`, 4 tests; pwa suite 475 green, typecheck and ESLint green
- [x] 3 Docs and version (c02d269, 1899e2c): README sections 1, 10, 11, 12; CHANGELOG 0.11.0; `npm run release:version -- pwa minor` (package.json, module.json, src/index.ts, lockfile version only)

## Decisions (auto)
- `localStorage`, not IndexedDB: the issue's choice; small entries, synchronous read-send-remove.
- A waiting Web Lock rather than `ifAvailable`: a skipped tab could miss an entry enqueued just before the holder's
  last read; waiting re-reads after the holder and costs nothing when the queue is empty.
- Minor version (0.11.0): additive, and every dependent range on pwa is checked before the bump.
