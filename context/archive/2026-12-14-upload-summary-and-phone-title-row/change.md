---
change_id: upload-summary-and-phone-title-row
title: "theme-notion: an upload summary over the list, and header actions on the title row on a phone"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: claude/upload-summary-and-phone-title-row
created: 2026-12-14
updated: 2026-12-14
---

## Intent

An adopting app's clips screen is being simplified on a phone. Its owner wants (1) the one header action (a history
link) on the title's row on a phone too, not under the title where it pushes the content down, and (2) over the
upload list one line saying how many files are done out of all, how many are uploading, queued or failed, with one
progress bar for the whole upload. Both are generic controls, so they belong in the theme:

- `PageHeader` `actionsPlacement="title-row-always"`: the title-row layout at every width.
- `UploadSummary`: the upload as a whole over `UploadList`, from the same `UploadFileItem` list.

## Context

- `themes/theme-notion/src/notion/PageHeader.tsx`: `"title-row"` puts the actions on the title's row from md up only.
- `themes/theme-notion/src/notion/Upload.tsx`: `UploadField`, `UploadList`, `UploadItem`; no summary of the list.
- `MiniProgress`/`Progress` and `Status` already exist; the summary reuses `Progress` and the rows' state colours.

## Constraints

- No change for existing callers: `"below"` and `"title-row"` render exactly as before (parity fixture unchanged for
  their cases).
- New copy keys in `notionMessages.en.upload`; an app's override stays partial.
- Minor version (new API): 0.63.0.

## Done

- `PageHeader actionsPlacement="title-row-always"` and `UploadSummary` (with six `summary*` copy keys), gallery,
  fixture, baselines, README, CHANGELOG; version 0.63.0.

## Notes

- Archived 2026-12-14: ships in `@softure-ai/theme-notion` 0.63.0.

- research kept short: two files, the existing components and their tests are the whole surface.
