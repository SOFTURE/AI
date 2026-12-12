# Plan review: pwa-write-queue

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Removing a sent entry by rewriting the whole stored array could erase an entry another tab enqueued between the read and the write. | Accepted: every write re-reads the stored queue first and changes only the entry by id, synchronously (no await between read and write), so no other tab's write lands in between. |
| 2 | Warning | A `send` that hangs holds the Web Lock and blocks the other tabs. | Accepted as is: documented; the app's `send` should time out (a server action follows the browser's fetch timeout). |
| 3 | Warning | A thrown `send` might be a bug, not the network; treating it as a network failure retries it on every reconnect. | Accepted: losing a write is worse than retrying it; the error goes to `onError` (default `console.error`). |
| 4 | Suggestion | Two hooks with the same name in one tab keep separate snapshots (the `storage` event never fires in the writing tab). | Accepted: documented as one `useWriteQueue` per name on a page; the lock still keeps sends single. |
| 5 | Suggestion | Queued writes are the user's data: on sign-out they must go. | Accepted: `getWriteQueueKey(name)` for `registerDeviceData({ storageKeys })`, in the README. |
