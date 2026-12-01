# Plan: theme-notion-detail-row-tone

## Approach
- `DetailRow` gains `readonly tone?: Tone` (type import from `tones.ts`).
- `DetailTable` renders `<td>` unchanged for a row without `tone`; with one it renders
  `<td data-tone={tone} className={cn(TONE_TEXT[tone], "[&_a]:text-inherit")}>`, so an app link inside the value
  (even one with its own text colour class) takes the state colour.
- `FoldRow` passes `details` to `DetailTable` as today, so it needs no change.

## Phases
### Phase 1: the prop (TDD)
- Tests first (red) in `tests/notion/DetailTable.test.tsx`: a row with `tone: "danger"` renders its value cell with
  `text-red` and `data-tone="danger"`; a row without a tone renders a bare `<td>` (no class, no `data-tone`); a link
  inside a toned value gets the inherit rule on its cell.
- Code, README (the DetailTable paragraph and example), CHANGELOG `## Unreleased`.
- Done when: `npx vitest run themes/theme-notion` passes; typecheck, lint, lint:language and the package build pass.

### Phase 2: the Design System artifact
- Patch `DetailTable` in the artifact's `bundle.js` (by `data-slot="detail-table"`), add any missing css rules to
  `bundle.css`, the `tone` field to `index.d.ts`, a toned row to the DetailTable card; render-check in Chromium.

## Decisions (auto)
- `tone: "default"` is still a toned cell (`text-foreground`, `data-tone="default"`): the app asked for it
  explicitly; only an absent tone leaves the cell bare, so existing markup stays byte-identical.
- Links inherit through `[&_a]:text-inherit` on the toned cell rather than relying on preflight alone, so a link
  styled by the app also reads in the state colour, as the issue asks.
- Released as a minor: a new optional field on an exported type.

## Progress
- [ ] Phase 1: the prop (TDD)
- [ ] Phase 2: the Design System artifact
