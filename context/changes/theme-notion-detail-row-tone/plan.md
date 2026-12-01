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
- Code, README (the DetailTable paragraph and example), CHANGELOG under `## 0.44.0`.
- Done when: `npx vitest run themes/theme-notion` passes; typecheck, lint, lint:language and the package build pass.

### Phase 2: the Design System artifact
- Patch `DetailTable` in the artifact's `bundle.js` (by `data-slot="detail-table"`), add any missing css rules to
  `bundle.css`, the `tone` field to `index.d.ts`, a toned row to the DetailTable card; render-check in Chromium.

## Decisions (auto)
- `tone: "default"` is still a toned cell (`text-foreground`, `data-tone="default"`): the app asked for it
  explicitly; only an absent tone leaves the cell bare, so existing markup stays byte-identical.
- Links inherit through `[&_a]:text-inherit` on the toned cell rather than relying on preflight alone, so a link
  styled by the app also reads in the state colour, as the issue asks.
- Rides theme-notion 0.44.0 (bumped on master in PR #1581, not yet published), its CHANGELOG entry under that
  heading: the coordinator asked for no second bump, and a new optional field fits that minor.

## Progress
- [x] Phase 1: the prop (TDD) (2abb665; red first: `npx vitest run themes/theme-notion/tests/notion/DetailTable.test.tsx` 2 failed, no `data-tone` on the cell; after: `npx vitest run themes/theme-notion` 77 files, 1568 tests passed, the existing exact-markup tests unchanged; `npm run typecheck`, `npx eslint` on the touched files, `npm run lint:language` and `npm run build` pass)
- [x] Phase 2: the Design System artifact (outside the repository: the `DetailTable` cell in `bundle.js` patched for `tone`, `[&_a]:text-inherit` appended to `bundle.css`, `tone` in `index.d.ts` for `DetailTable` and `FoldRow` details, a toned example on the DetailTable card; checked in headless Chromium: no page error, toned cells carry `data-tone` and the tone colour (danger rgb(200, 65, 61), a link inside it the same), untoned cells the text colour; the publish runs from the session, not from this branch)
