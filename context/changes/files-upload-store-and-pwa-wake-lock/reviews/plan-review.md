# Plan review: files-upload-store-and-pwa-wake-lock

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A record saved by a newer version could have another shape; `list` must skip records it cannot read instead of failing the whole list. | Accepted: phase 1 tests "records of another shape ignored". |
| 2 | Warning | The wake lock is released when the page is hidden; without a new request on `visibilitychange` the screen would lock after the first app switch. | Accepted: phase 2 requests again when shown. |
| 3 | Suggestion | Personal data on a shared device: the store's database must be cleared on sign-out. | Accepted: README shows `registerDeviceData({ indexedDb: [{ database }] })`. |
