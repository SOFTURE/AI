# Research: files-low-space-refuses-writes

- `checkFilesHealth` (`modules/files/src/server/health.ts`) runs the driver's `check()` (a probe write and `statfs` on
  the local disk; `freeBytes: null` on S3) and fails under `health.minFreeBytes` (1 GiB default).
- `@softure-ai/ops` answers 503 when any module check fails (`runHealthChecks`), so one module's low space marks the
  whole app unavailable.
- Writes: `saveFile` (also behind `saveFileFromUrl`, the Google Photos save and `finalizeUpload`) and `createUpload`
  (opens a session; chunks follow). `files.storage_full` already exists (`FilesUploadErrorCode`, English copy,
  `507` for a chunk that hits `ENOSPC`).
- Dependents: `modules/crawler` asks `^0.14.1`; a patch keeps it satisfied.
