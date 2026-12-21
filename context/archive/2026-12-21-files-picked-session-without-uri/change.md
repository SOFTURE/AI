---
change_id: files-picked-session-without-uri
title: "A Google Photos pick arrives: the Picker client reads a picked session without pickerUri"
status: archived
archived_at: 2026-12-21
roadmap_item: null
branch: claude/files-picker-session-without-uri
created: 2026-12-21
updated: 2026-12-21
---

## Intent
An adopting app polls a Google Photos Picker session until `mediaItemsSet`. Once the user tapped Done, Google answers
the session without `pickerUri` (logged in production 2026-12-21: fields `expireTime,id,mediaItemsSet,pickingConfig`,
`mediaItemsSet: true`). The client's schema required `pickerUri`, so `getPickerSession` answered
`files.picker_failed` and the app kept polling a session that was already picked; the pick never arrived.

## Context
- `modules/files/src/server/photos-picker.ts`: `sessionSchema`, `toSession`, `createPickerSession`, `getPickerSession`.
- `modules/files/src/testing/fake-photos-picker.ts`: the fake kept `pickerUri` after a pick, so no test could see it.

## Constraints
- A new session still needs its page: `createPickerSession` refuses one without it.
- Released as a patch (0.14.3): the only change of a type is `PickerSession.pickerUri` widened to `string | null`;
  the one dependent in this repository (crawler, `^0.14.1`) does not use the Picker.

## Notes
- Research and frame skipped: the cause is a single schema field, proven by the production log.

## Decisions (auto)
- `NewPickerSession` (pickerUri always a string) for `createPickerSession`, so callers that open the page keep a
  string without a null check.
