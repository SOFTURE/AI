# Research: ui-text-area-field

## Findings
- `foundation/ui/src/ui/form-fields.tsx`: `TextField` = `useFieldValue(name, defaultValue)` for the replayed value,
  `useFieldIds` for ids, the shown error and `aria-describedby`, `Field` for the frame, and an uncontrolled input keyed
  by the replayed value so a rejected submit remounts it with what was typed.
- `foundation/ui/src/ui/field.tsx`: `INPUT_FRAME_CLASS` holds the border, focus and error looks plus a fixed `h-10`
  and no vertical padding; `INPUT_CLASS` adds the sans face.
- `ActionForm`'s `getFirstInvalidControl` already treats `HTMLTextAreaElement`, so required/invalid focus works.
- CSS is compiled by `scripts/build-css.mjs` from the classes in `src/`, so new utilities are picked up.
- Only theme-notion has a textarea (its own `Textarea`, `field-sizing-content`); no `@softure-ai/*` package builds a
  textarea field on ui.

## Options
1. CSS `field-sizing: content`: no JS, but unsupported in some engines and ignores `rows` as the minimum.
2. Measure `scrollHeight` in a layout effect and on input (chosen): works everywhere; `rows` stays the minimum because
   the height is reset to `auto` before measuring.
