# Plan: theme-notion-external-link-1634

## Approach
- New `src/notion/ExternalLink.tsx`: `GitHubIcon` (svg, `currentColor`, 24 px default, `aria-hidden`),
  `ExternalLinkTarget` type `{ icon?: ReactNode; label?: string; hint?: string }`, `ExternalLinkHint` (the `sr-only`
  span), `ExternalTextLink` (`a` with `target="_blank"`, `rel="noreferrer"`, children, trailing icon `size-3.5`
  muted, hint) and `EXTERNAL_LINK_REL`.
- Copy: `notionMessages.en.externalLink = { newTab: "opens in a new tab", newTabAt: "opens in {destination}, new tab" }`;
  `hint` overrides the whole text.
- `ListEntry` `external?: boolean | ExternalLinkTarget`: only with `href`; the link gets `target`/`rel` and the hint,
  `list-entry-arrow` gets `data-external` and draws `external.icon` or lucide `ExternalLink` at `size-4` with the
  theme's stroke. Without `external` nothing changes.
- Gallery case `ListEntry[external]` (a GitHub row and a default external row) and `ExternalTextLink`; slot fixture,
  baselines, README, CHANGELOG `Unreleased`.

## Phases
### Phase 1: external rows, GitHub mark, text link (TDD)
- Tests first (red) in `tests/notion/List.test.tsx` and a new `tests/notion/ExternalLink.test.tsx`: an external row has
  `target="_blank"`, `rel="noreferrer"`, the given icon, no chevron, a name naming the destination; the default icon
  and hint; `hint` override; a plain `href` row unchanged; `GitHubIcon` uses `currentColor`; `ExternalTextLink`.
- Code, gallery case, fixture, baselines, README, CHANGELOG; Chromium check at 390 and 1280 px, light and dark.
- Done when: theme-notion tests with coverage and `tests/repo` pass; typecheck, lint, build.

### Phase 2: Design System artifact
- Patch the ListEntry module of `bundle.js`, add `GitHubIcon` and `ExternalTextLink`, missing classes, types, the List
  card; publish.

## Decisions (auto)
- Hint in brackets after the title, not after a comma: Chromium joins the `sr-only` span with a space.
- Option 1 of the research; the prop is named `external` as the issue proposes; `label` is the destination's name.
- Default icon: lucide `ExternalLink` (the box with an arrow), the common sign for a new tab.
- Minor release of theme-notion: new optional props and exports only.

## Progress
- [x] Phase 1: external rows, GitHub mark, text link (TDD) (db6812e; red first: the new tests failed on the missing
  `ExternalLink` module; after: `npm run test:coverage -w @softure-ai/theme-notion` 80 files, 1675 passed, statements
  96.48 %, branches 91.81 %; `notion-slots.json` by `UPDATE_FIXTURES=1` (only the new `ListEntry[external]` case
  added); `npm run test:visual` 256 passed after the four `gallery.png` baselines were regenerated in Chromium 1243;
  Chromium check of the case at 390 and 1280 px, light and dark: icons 16x16 in `muted-foreground`, names
  "Fix the nightly deploy (opens in GitHub, new tab)" and "Workflow run 7 (opens in a new tab)", the in-app row keeps
  the chevron, no console error; typecheck, ESLint, the language gate, `npm run build` and the pre-push
  `test:changed` pass)
- [x] Phase 2: Design System artifact (version 139-140: the ListEntry module of `bundle.js` patched for `external`
  and extended with `GitHubIcon`, `ExternalTextLink`, `describeExternalLink`, `drawExternalLinkIcon`,
  `EXTERNAL_LINK_REL`; 5 rules appended to `bundle.css`; types in `index.d.ts`; the List card shows an external
  GitHub row, a default external row and two text links; checked in Chromium at 390 px light and 1280 px dark, same
  names and sizes, no console error)
