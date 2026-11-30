# Research: seo-static-site-serializers

## What exists
- `buildRobots(settings)` returns `{ rules, sitemap }` (Next's `MetadataRoute.Robots` shape, plus `other` lines);
  `buildSitemap(settings)` returns `SitemapUrl[]` (Next's `MetadataRoute.Sitemap` shape). Both are pure and exported
  from the root.
- Settings come from `resolveSeoSettings(options, { appOrigin, routes })`; `options` must already be parsed by
  `seoOptionsSchema`, and the routes live only in the module manifest (`/sitemap.xml`, `/indexnow-key.txt`).
- `buildCanonicalUrl(path, settings)` gives the canonical URL a page should name.
- The blog has `serializeJsonLd` (JSON with `<` escaped) in `modules/blog/src/pages/json-ld.ts`; seo has no head
  helper at all.

## How Next serializes (next/dist/build/webpack/loaders/metadata/resolve-route-data.js)
- robots: per rule `User-Agent: <ua>` lines, then `Allow:`, `Disallow:`, `Crawl-delay:`, then each `other` key's
  values as `<key>: <value>`, then an empty line; after all groups `Host:` and `Sitemap:` lines.
- sitemap: `<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
  per URL `<url>` with `<loc>`, `<lastmod>` (ISO string), `<changefreq>`, `<priority>`, each on its own line; no XML
  escaping of the values.

## Findings
- Matching Next's text line for line keeps one output for both kinds of site (tests assert literals).
- Escaping: `&`, `<`, `>` in a sitemap `<loc>` must be escaped for valid XML (Next relies on URLs never holding
  them); head attributes need `&`, `"`, `<`, `>` escaped; the JSON-LD needs `<` escaped so a value cannot close the
  script tag.
- robots values are validated by the option schema, but a `Robots` built by hand could hold a line break and inject a
  directive: the formatter must refuse it.
