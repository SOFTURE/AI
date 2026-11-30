# Plan: seo-static-site-serializers

## Approach
Four pure modules in the root entry of `@softure-ai/seo`, reusing the existing builders and settings:
- `src/static-settings.ts`: `resolveStaticSeoSettings(input)` parses `input` with `seoOptionsSchema` (a readable error
  on failure) and resolves it with `origin` as the app origin and `SEO_ROUTES` (moved to `settings.ts`, also used by
  the manifest).
- `src/robots-txt.ts`: `formatRobotsTxt(robots)`, Next's text; throws on a value with CR or LF.
- `src/sitemap-xml.ts`: `formatSitemapXml(urls)`, Next's XML with `&<>"'` escaped in `<loc>`.
- `src/head.ts`: `SeoPage` input, `SeoHeadTag` discriminated union (`title`, `meta` by `name` or `property`, `link`,
  `script`), `buildSeoHeadTags(page, settings)`, `renderSeoHead(page, settings)`, `serializeJsonLd(data)`. Canonical
  via `buildCanonicalUrl`; an image path becomes absolute on the site origin (a file: no trailing-slash rule); the
  Twitter card is `summary_large_image` with an image, `summary` without.

## Phases
### Phase 1: serializers (TDD)
- Tests first, red: `tests/robots-txt.test.ts`, `tests/sitemap-xml.test.ts`, `tests/head.test.ts`,
  `tests/static-settings.test.ts` (literal outputs, escaping, failure cases, empty lists).
- Implement the four modules, export them from `src/index.ts`; README section "Static sites", CHANGELOG `Unreleased`.
- Done when: `npx vitest run modules/seo` passes, `npm run typecheck`, `npm run lint` pass, `npm run build -w
  @softure-ai/seo` builds.

## Decisions (auto)
- Root entry, not a new `./static` entry: the root is already framework-free and Workers-safe.
- Both a structured tag list and an HTML string, so a prerender script can inject the string and a React head manager
  can map the tags.
- Patch release (0.2.4): the blog depends on `^0.2.0`, a minor would break that range.

## Progress
- [x] Phase 1: serializers (four new test files red before the code, 13 failures; after: `npx vitest run modules/seo`
  15 files, 132 tests passed; `npm run typecheck`, ESLint on modules/seo, `npm run build`, `npm run lint:language` pass) d6714e3
