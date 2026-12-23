# Implementation review: ui-text-area-field

Verdict: approve.
- `TextAreaField` reuses `useFieldValue`, `useFieldIds` and `Field`, so replay, the explicit-over-replayed error and
  `aria-describedby` behave exactly as in `TextField`; the uncontrolled textarea is keyed by the replayed value.
- Growth: `fitTextareaToContent` measures from `height: auto`, so `rows` stays the minimum; it runs on mount (also
  after a replay remount), on every edit and when a controlled owner sets the value. Checked in Chromium with the
  built css, not only with the stubbed `scrollHeight` of the unit tests.
- `INPUT_CLASS` and `NUMBER_INPUT_CLASS` keep their exact strings (existing equality tests pass); `TEXTAREA_CLASS`
  drops only `h-10` and adds `block py-2 resize-none`.
- Additive API, CHANGELOG under `## Unreleased`; no version bump, the coordinator releases the batch.
