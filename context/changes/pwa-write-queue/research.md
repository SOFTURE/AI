# Research: pwa-write-queue

## Question
What does an offline write queue need in the browsers the package targets (Chromium on Android, Safari on iOS), and
what in `@softure-ai/pwa` can it build on?

## Findings
- **Storage.** `localStorage` is synchronous, per origin, shared by every tab, about 5 MB per origin; `setItem` throws
  `QuotaExceededError` when full, and reading `window.localStorage` itself throws where storage is blocked (sandboxed
  frames, some private windows). `install-offer-storage.ts` already handles both by catching and answering a value.
  IndexedDB would hold more, but is asynchronous and would make "read, send, remove" harder to reason about for a
  handful of small entries; the issue asks for `localStorage`.
- **Other tabs.** A write in one tab fires a `storage` event in the others (never in the writer), which keeps every
  tab's view of the queue current.
- **One sender across tabs.** The Web Locks API (`navigator.locks.request(name, callback)`) holds a named lock across
  every tab of the origin; Chromium since 69, Safari since 15.4, so every installed-app target has it. A waiting
  request runs once the holder releases, so the second tab re-reads the queue after the first tab finished and finds
  nothing left. Without the API the queue still sends one at a time within a tab; the idempotency key is what keeps the
  server from storing an entry twice.
- **Exactly once on the server.** A send can reach the server and lose its answer (the network drops after the
  request). Only a client-generated key that the server checks makes the retry harmless: `crypto.randomUUID()`
  (secure contexts; an installed app is always one).
- **How a send fails.** A Next.js server action called offline rejects (`TypeError: Failed to fetch`) instead of
  answering, so a thrown `send` must count as a network failure, never as a refusal, and keep the entry.
- **Online state.** `navigator.onLine` is `false` only when there is certainly no network; `true` may still fail, which
  the network failure path covers. `useIsOnline` already subscribes to `online`/`offline`.
- **Sign-out.** Queued writes are the signed-in user's data on the device: `registerDeviceData({ storageKeys })` clears
  a `localStorage` key on sign-out, so the queue's key must be known to the app (a key function).

## Recommendation
A framework-free `createWriteQueue({ name, send, … })` over `localStorage` (memory fallback), Web Locks when present,
a `storage` listener, and `useWriteQueue` on top of it with `useSyncExternalStore` and `useIsOnline`.
