# Research: files-archive-tier

- Every byte access goes through `getFilesOptions(config).storage`: `openFile` and `removeMarkedFile`
  (`src/server/files.ts`), `serveFile` (`src/server/serve.ts`, links and the owner's view), `saveFile` and the upload
  sessions (`save.ts`, `uploads.ts`, main storage only: new files always land in the main tier), the health check.
- `deleteFile`, `pruneFiles` and `deleteFilesUserData` all end in `removeMarkedFile`: one place to follow the tier.
- `files.files` has no location column; the storage key is derived from the id (`ab/cd/<uuid>`), so the same key
  works in both storages and a move needs only a tier flag (migration 0003, default `main`).
- `MemoryStorage` gives a second driver for tests; `setFailing` covers refused writes.
- `StoredFile` gains `tier`: two tests that compare a whole saved file add it; no other workspace package builds a
  `StoredFile`.
