# Plan: html-parser-css-what

## Approach
Parse with `htmlparser2` (`parseDocument`), query with `css-select@7` (`selectAll`, `selectOne`), walk and edit the
`domhandler` tree with `domutils` (`removeElement`, `textContent`, `getAttributeValue`). In `seo`, a module of its own
(`dom-to-markdown.ts`) turns the cleaned tree into Markdown the way `node-html-markdown` did for the tested cases:
ATX headings, `**`/`_`, links and images, `-` bullets and numbered lists (nested by indentation), fenced code,
blockquotes, `---`, GitHub tables with padded columns, Markdown characters in text escaped.

## Phases
1. **Red test.** `tests/repo/published-overrides.test.ts`: for every published workspace package, walk its production
   closure in `package-lock.json` (Node resolution over lock paths) and fail when a package in it declares a dependency
   that a root `overrides` entry targets with a range that does not intersect the override. Fails today on
   `css-select -> css-what ^6.1.0` for `security` and `seo`.
2. **security.** `readable-text.ts` on `htmlparser2` + `css-select`; dependencies swapped; existing
   `readable-text.test.ts` unchanged and green; README mentions of `node-html-parser` updated.
3. **seo.** `html-to-markdown.ts` on the same stack plus `dom-to-markdown.ts`; new tests for lists, nested lists,
   code, blockquote, emphasis, escaping; existing tests unchanged and green; dependencies swapped.
4. **Lockfile and release prep.** `npm install` (lockfile), drop the now unused root `css-select` override if nothing
   else needs it, CHANGELOG entries, versions `security` 0.2.15 and `seo` 0.2.6 (patch: dependents pin `^0.2`).

## Done when
- The repository test passes; security and seo suites green; typecheck, lint (with language), build green.
- `npm ls css-what --omit=dev` under both packages shows only 8.x.

## Progress
- [x] 1 Red test (6be563b; failed on `node_modules/css-select declares css-what@^6.1.0` for security and seo)
- [x] 2 security (2175631; readable-text.test.ts 13/13 unchanged)
- [x] 3 seo (9c1c8ac; html-to-markdown.test.ts unchanged, html-to-markdown-blocks.test.ts 6 new; seo 138/138)
- [x] 4 Lockfile and release prep (root `css-select` override removed, nothing needs it; `npm ls css-what --all` shows only 8.1.0
  under css-select 7; security 0.2.15 (shared with the unreleased security-response-headers change), seo 0.2.6; blog and files suites 1077 passed)

## Decisions (auto)
- Swap the parser rather than make it an optional peer dependency (issue comment): with `htmlparser2` the parser's
  closure is 10 small packages with no advisories, `readable-text` already sits in its own entry point so `/server`
  never loads it, and an optional peer would make every current `readable-text` user install it by hand.
- An in-house Markdown serializer instead of `turndown` or unified: no extra closure, and the output stays the one the
  tests pin.
