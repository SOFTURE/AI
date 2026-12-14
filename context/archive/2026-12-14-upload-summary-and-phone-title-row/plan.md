# Plan: upload-summary-and-phone-title-row

## Approach
- `PageHeader`: `PageHeaderActionsPlacement` gains `"title-row-always"`; `TITLE_ROW_CLASSES` holds both placements'
  header, title, actions-column, actions and row-start classes; `data-actions-placement` names the placement used.
- `Upload.tsx`: `UploadSummary({ items, messages, className })`: `role="group"` named `summaryLabel`; total line
  `summary` (`{done}`, `{total}`); a `Status` per non-zero count of uploading, queued, paused, failed; `Progress` of the
  bytes sent (done whole, uploading/paused by `progress`; by files when all are empty), `bg-green` and
  `data-complete` when all are done; nothing for an empty list. Copy keys in `en.upload`.
- Export, gallery cases, parity fixture, README, CHANGELOG, version 0.63.0.

## Phases
1. **Components and unit tests, test-first** (`PageHeader.test.tsx`, `Upload.test.tsx`): exact markup of
   `title-row-always` (no crumbs, crumbs and icon, nothing to place); summary counts, share, paused share, complete,
   empty, empty files, app wording, English copy.
2. **Gallery, fixture, baselines, docs, version.** Cases `UploadSummary` and
   `PageHeader[actionsPlacement=title-row-always]`; `UPDATE_FIXTURES=1` parity; visual baselines refreshed with
   Playwright's Chromium; README; CHANGELOG; `npm run release:version -- theme-notion minor`.

## Done when
- The new tests pass; theme-notion's unit suite, typecheck, lint, language gate, the visual job and the pull
  request's CI are green; existing parity entries unchanged.

## Progress
- [x] 1 Components and unit tests (79435d5): 3 PageHeader tests (exact markup, crumbs and icon rows, nothing to place), 7 UploadSummary tests (empty, counts and byte share, paused share, complete green, empty files by count, app wording, English copy); message-layer case for `summaryLabel`, the counted keys checked in Upload.test.tsx; theme-notion suite 1855 green
- [x] 2 Gallery, fixture, baselines, docs, version (79435d5, 4ecc9c4): 2 gallery cases, parity fixture (only new entries), the 4 `gallery.png` baselines refreshed in Playwright 1.66 Chromium (master baselines passed locally first: 260/260), README, CHANGELOG 0.63.0, `release:version -- theme-notion minor`

## Decisions (auto)
- A new placement rather than changing `"title-row"`: other apps rely on the phone layout of `"title-row"`.
- The summary measures bytes, not files: one big clip uploading moves the bar; files only when every file is empty.
