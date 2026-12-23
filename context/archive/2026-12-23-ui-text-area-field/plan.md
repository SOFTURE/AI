# Plan: ui-text-area-field

## Approach
One phase, tests first, then the component.

## Phases
### Phase 1: TextAreaField
- Tests first (`foundation/ui/tests/text-area-field.test.tsx`): markup (textarea with `TEXTAREA_CLASS`, `rows`
  default 3 and custom, `maxLength`, `required`, label `for`); error and hint wiring (`aria-invalid`,
  `aria-describedby`); replay of a rejected `ActionForm` value and field error (multi-line text kept); explicit error
  wins; growth: height follows `scrollHeight` on mount and on input; controlled `value` + `onValueChange`.
- `field.tsx`: split the frame from the fixed height; export `TEXTAREA_CLASS` (frame, sans, `py-2`, `resize-none`).
  `INPUT_CLASS` and `NUMBER_INPUT_CLASS` keep their exact classes.
- `form-fields.tsx`: `TextAreaField`, `TextAreaFieldProps`, `TextAreaFieldSlot`.
- README fields row and a short example; CHANGELOG `## Unreleased`.
- Done when: `npx vitest run foundation/ui`, `npm run typecheck`, `npm run lint` pass.

## Progress
- [x] Phase 1: TextAreaField (5dba223; red first: the new test file failed to import `TextAreaField`/`TEXTAREA_CLASS`; after: `npx vitest run foundation/ui` 701 passed, `npm run typecheck` and ESLint green, `npm run build` of ui emits `resize-none` and `py-2` in styles.css; Chromium check of the growth with the built css: 3 rows 78 px, six lines 138 px with no scrollbar, back to 78 px)
