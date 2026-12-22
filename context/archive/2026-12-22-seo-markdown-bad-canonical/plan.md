# Plan: seo-markdown-bad-canonical

## Approach
One phase, tests first.

## Phases
### Phase 1: guards
- Tests first: `htmlToMarkdown` with a canonical link that is not a URL keeps the given URL; `createPageMarkdown` with
  such a page answers Markdown; with a body that fails to read, it answers `null` and reports once through `onError`.
- `URL.canParse(canonical, base)` in `buildFrontmatter`; try/catch around reading and converting in the proxy.
- Done when: the seo tests, typecheck and lint pass.

## Progress
- [x] Phase 1: guards (2fac3a2; tests first: 3 new tests red, then green; seo 141 tests, typecheck and lint green locally)
