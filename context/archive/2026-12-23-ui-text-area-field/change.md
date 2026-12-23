---
change_id: ui-text-area-field
title: "ui: TextAreaField, a multi-line text field for ActionForm (issue #1963)"
status: archived
roadmap_item: null
issue: 1963
branch: claude/project-thread-tllqp3
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An app that needs text of several lines in an `ActionForm` uses a `TextAreaField` from `@softure-ai/ui` instead of
building its own from `Field`, `useFieldValue`, `useFieldError` and `INPUT_CLASS`.

## Context
- Issue #1963 (labels `enhancement`, `pkg: ui`). `ui` 0.3.13 has `TextField`, `SelectField`, `CheckboxField`,
  `MoneyField`, `PasswordField`, `ColorField`, but no multi-line field.
- `INPUT_CLASS` carries a fixed `h-10`, so a textarea on it needs overrides.

## Scope
- `TextAreaField` with the `TextField` contract: `name`, `label`, `id`, `hint`/`hintAs`/`hintProps`, `error`,
  `required`, `defaultValue` or controlled `value` + `onValueChange`, `placeholder`, `maxLength`, `autoComplete`,
  `classNames` (`textarea` slot), `unstyled`, copy props; error wiring and replay after a rejected action.
- `rows` (default 3) is the starting and minimum height; the field grows with its content.
- `TEXTAREA_CLASS` exported next to `INPUT_CLASS`.
- Tests, README, CHANGELOG under `## Unreleased`. No version bump: the coordinator releases the batch.
- Out of scope: theme-notion's own `Textarea` (a separate package).

## Decisions (auto)
- Growth by measuring `scrollHeight` on mount, on input and on a new controlled value, not CSS
  `field-sizing: content`: the CSS property is not in every engine and ignores `rows` as a minimum.
- No `maxRows`: the issue does not ask for it; the field can be capped by the app through `classNames.textarea`
  (`max-h-*` with `overflow-y-auto`).

## Notes
- frame skipped: the issue names the gap and the proposal.
