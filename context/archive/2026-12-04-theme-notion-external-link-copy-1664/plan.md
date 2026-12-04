# Plan: theme-notion-external-link-copy-1664

## Approach
- `src/notion/ExternalLink.tsx`: `ExternalLinkMessages` type (`{ newTab; newTabAt }`); `describeExternalLink(target,
  messages = en.externalLink)`; `ExternalTextLink` renders `<ExternalLinkHint>` and uses `text-inherit`.
- New client module `src/notion/ExternalLinkProvider.tsx`: the context, `ExternalLinkProvider({ messages, children })`
  (merges a partial over the English copy) and `ExternalLinkHint({ label, hint })`, the visually hidden span.
- `src/notion/List.tsx`: `ListEntry external` renders `ExternalLinkHint` too.
- Exports from `src/index.ts`; tests in `tests/notion/ExternalLink.test.tsx` and the ListEntry suite (provider copy,
  per-link hint wins, colour inherits); README "A row that leaves the app"; CHANGELOG `## Unreleased`.
- Gallery: wrap nothing new; refresh `gallery.png` if the muted case moves.
- Design System artifact: the provider and hint in `bundle.js`, `text-inherit` on the link, types, card notes.

## Phases
### Phase 1: provider copy and inherited colour (TDD)
- Tests first (red), then code, README, CHANGELOG, gallery baseline.
- Done when: `npx vitest run themes/theme-notion tests/repo` passes; typecheck, lint and
  `npm run build -w @softure-ai/theme-notion` pass.

### Phase 2: Design System artifact
- Patch and publish; check in Chromium.

## Decisions (auto)
- Option 1 of the research: a focused provider plus a client hint island, keeping both components server-safe.
- `text-inherit` by default rather than documenting a class: the issue's first choice, and the same look in plain text.
- Minor release of theme-notion (new exports, no dependent range broken).

## Progress
- [x] Phase 1: provider copy and inherited colour (TDD) (bf2e289; red first: the ExternalLink and List suites failed
  to load without `ExternalLinkProvider`; after: 48 passed, `npx vitest run themes/theme-notion tests/repo` 115 files,
  2996 passed, 81 skipped; typecheck, ESLint, the language gate and `npm run build` pass; `gallery.png` refreshed in
  the four projects with Chromium 1243, the gallery spec passes with axe; the new case shows the link red in a red line)
- [x] Phase 2: Design System artifact (seq 145-146: `ExternalLinkProvider`, `ExternalLinkHint` and
  `describeExternalLink(target, messages)` in `bundle.js`, `text-inherit` on the link and `.text-inherit` in
  `bundle.css`, types in `index.d.ts`, the List card; `lastChange` in the index; checked in Chromium: provider copy
  announced, a link's `hint` wins, the link in a red line computes the line's red, no page error)
