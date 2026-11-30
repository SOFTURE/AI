---
change_id: seo-static-site-serializers
title: "seo: robots.txt, sitemap.xml and head/JSON-LD serializers a static site can use (issue #1539)"
status: archived
roadmap_item: null
issue: 1539
branch: claude/project-thread-bctaqe
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
A static site (Vite + React, a prerendered SPA) writes its `robots.txt` and `sitemap.xml` and injects its `<head>`
tags with JSON-LD from `@softure-ai/seo`, with the same canonical, crawler and Open Graph rules a Next.js app gets,
without a `softure.config.ts` and without `next`. Issue #1539 (`enhancement`, `pkg: seo`).

## Context
The package builds robots and the sitemap as Next's `MetadataRoute` objects and leaves the text to Next. Its settings
come from the module registered in an app's config. A static site has neither, so it rebuilds the files and the head
by hand and duplicates the rules (found in an adopting app's quality and security review).

## Scope
- Settings without a config: `resolveStaticSeoSettings({ origin, ...seoOptions })`, validated by the module's schema.
- `formatRobotsTxt(robots)`: the text Next writes for the same `Robots`.
- `formatSitemapXml(urls)`: the XML Next writes for the same entries, with XML escaping.
- `buildSeoHeadTags(page, settings)` (a structured tag list) and `renderSeoHead(page, settings)` (an HTML string):
  title, description, canonical, Open Graph, Twitter card, robots `noindex`, JSON-LD scripts; plus `serializeJsonLd`.
- Tests, README, CHANGELOG. Release as a patch (the blog's ranges are `^0.2.0`).
- Out of scope: changing the Next adapter's output (Next keeps serializing its own metadata routes), the blog's own
  JSON-LD helper, and changing the adopting app.

## Constraints
- Root entry only: no `next`, no Node-only API (the root is Workers-safe).

## Done
`@softure-ai/seo` (next release, patch): `resolveStaticSeoSettings`, `formatRobotsTxt`, `formatSitemapXml`,
`buildSeoHeadTags`, `renderSeoHead`, `renderSeoHeadTags`, `serializeJsonLd`, `SEO_ROUTES` in the root entry; four new
test files; README "Static sites"; CHANGELOG `Unreleased`.

## Notes
- frame skipped: a reported gap with one proposed shape.
- Archived 2026-11-30: static sites write robots.txt, sitemap.xml and the page head from the seo root entry.
