# Plan: pwa-favicon-route

## Approach
`PWA_TAB_ICON` (the registry's `icon-32.png` entry, named), `FAVICON_PATH = "/favicon.ico"`, and
`createFaviconRoute(options: IconRouteOptions): () => Response` drawing `PWA_TAB_ICON` with `getGlyphScale`. The
module's `routes` gain `favicon`, `mount` gains `app/favicon.ico/route.ts`. README §1 and §4, CHANGELOG under
Unreleased; patch release 0.11.4.

## Decisions (auto)
- D1 Draw the PNG at `/favicon.ico` instead of a redirect to `/pwa/icons/icon-32.png`: one request, no redirect for
  a browser to follow, same bytes.
- D2 The same options type as the icon route, so an app passes one object to both.
- D3 No `.ico` encoding: browsers take a PNG at that address.

## Phase 1 (test first)
- `tests/routes.test.ts`: the favicon route answers 200 `image/png`, 32 × 32, byte for byte the icon route's
  `icon-32.png` with the same options; another mark gives other bytes. `tests/module.test.ts`: `routes.favicon`.
- Done when: pwa suite, repository tests, typecheck, ESLint, language gate and the build are green.

## Risks and rollback
- New exports only. Rollback: revert the PR.

## Progress
- [x] Phase 1 (1a37341): red first (the new tests failed: `createFaviconRoute` not exported), then green. pwa suite
  28 files, 496 passed (2 new); `tests/repo` green except `deploy-workflows.test.ts`, which needs `ssh-keygen` the
  session lacks (unrelated, CI runs it); typecheck, ESLint, language gate clean; `npm run build` green, dist
  `next/routes.js` exports `createFaviconRoute`.
