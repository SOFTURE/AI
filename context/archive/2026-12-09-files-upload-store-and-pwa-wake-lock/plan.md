# Plan: files-upload-store-and-pwa-wake-lock

## Approach
Two small opt-in modules with injectable browser parts, tested in Node (fake IndexedDB, happy-dom) and the store also
in real Chromium across a page reload.

## Phases
1. **Upload store (TDD).** `modules/files/src/client/upload-store.ts`: `createUploadStore({ database, indexedDB? })`
   with `save`, `setSession`, `list` (oldest first, files rebuilt with name, type and `lastModified`), `remove`,
   `clear`; never throws. Exported from `./client`. Tests: `modules/files/tests/client-upload-store.test.ts`
   (round trip, order, session update, remove, clear, no IndexedDB, a failing open, a failing write, an unknown id,
   records of another shape ignored) and `client-upload-store-browser.test.ts` (Chromium: saved before a reload, listed
   and readable after it). Done when: both green.
2. **Screen wake lock (TDD).** `modules/pwa/src/react/screen-wake-lock.ts` (`holdScreenWakeLock(env)` watcher: request,
   request again when shown, release on stop, unsupported and refused requests are no-ops) and
   `use-screen-wake-lock.ts` (`useScreenWakeLock(isActive)`). Tests: `modules/pwa/tests/screen-wake-lock.test.ts(x)`.
3. **Docs and versions.** files README §4.3, pwa README; CHANGELOGs; files 0.7.0, pwa 0.8.0.

## Done when
- Typecheck, lint, language gate, both suites and repository tests green; CI green on the pull request.

## Progress
- [x] 1 Upload store (modules/files/tests/client-upload-store.test.ts 19 green, branch coverage 100%; client-upload-store-browser.test.ts green in Chromium: saved before a reload, listed after it)
- [x] 2 Screen wake lock (modules/pwa/tests/screen-wake-lock.test.tsx 17 green, branch coverage 100%)
- [x] 3 Docs and versions (files README §4.3, pwa README §1, §10, §12; CHANGELOGs; files 0.7.0, pwa 0.8.0) — fefebfd, 122cffa, c39919b

## Decisions (auto)
- A store beside the queue, not an option of `createUploadQueue`: the adopting app has its own list with pause and
  resume rules, and a store fits both; wiring it into `createUploadQueue` can follow when an app needs it.
- Records keep the blob with its name, type and `lastModified` instead of the `File`: the same on every engine.
- Minor bumps (new exports only).
