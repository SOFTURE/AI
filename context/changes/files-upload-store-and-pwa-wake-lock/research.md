# Research: files-upload-store-and-pwa-wake-lock

## How it works today
- `modules/files/src/client/upload-queue.ts`: an in-memory list (`Map` of entries with the `File` and the session);
  nothing outlives the page.
- `modules/files/src/client/send-upload.ts`: reads the session's `HEAD` and sends only missing chunks, so a stored
  session plus the stored file is everything a resume needs.
- `modules/pwa/src/react/`: hooks built on small framework-free watchers (`watchServiceWorker`, `watchPullToRefresh`)
  with injectable browser parts; tests use happy-dom.
- `modules/pwa/src/device-data.ts`: `registerDeviceData({ indexedDb: [{ database }] })` deletes a database on sign-out.

## Platform facts (checked 2026-12-09)
- iOS Safari and home-screen apps: Background Sync, Periodic Sync and Background Fetch unsupported
  (firt.dev/notes/pwa-ios, caniuse). The page is frozen when the screen locks; nothing sends until it is shown again.
- Chrome keeps Background Fetch (the deprecation intent was withdrawn on 2025-12-01); out of scope here.
- Structured clone of a `File` in Node gives a `Blob` without the name: store `{ blob, name, type, lastModified }`
  and rebuild the `File` on read, which also holds in every browser.
- Screen Wake Lock: `navigator.wakeLock.request("screen")`; the sentinel is released when the document is hidden.

## Tests available
- Node tests with `fake-indexeddb` (new root devDependency) for the store's logic and failures.
- Real Chromium (`modules/files/tests/chromium.ts`, Playwright) for the store across a real page reload.
- happy-dom for the wake-lock hook.

## Risks
- A big file copied into IndexedDB doubles its space on the phone while it waits; the store deletes it as soon as
  the upload finishes or is removed, and a refused write (quota) leaves the upload running without persistence.
