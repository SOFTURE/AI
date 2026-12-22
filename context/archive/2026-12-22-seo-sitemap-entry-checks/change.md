---
change_id: seo-sitemap-entry-checks
title: "seo: a contributor's sitemap entry is checked field by field and its values are escaped in the XML"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
One contributor's malformed entry must not take the whole sitemap down or change its XML. Today `buildSitemap` checks
only a contributor entry's `path`; its `lastModified`, `changeFrequency` and `priority` pass through as they come, and
`formatSitemapXml` writes `changefreq` and `priority` without escaping.

## Context
- The app's own entries are checked at startup by the options schema; contributors run at request time and are
  typed, but written by the app (`buildSitemap` already treats their result as outside input).
- Next writes sitemap.xml itself from `buildSitemap`'s result; `formatSitemapXml` is the static-site path.

## Scope
- `buildSitemap`: an entry that is not an object is logged and left out; a `lastModified` that is not a valid Date, a
  `changeFrequency` outside the sitemap's values and a `priority` that is not a finite number from 0 to 1 are each
  logged and left out of the entry, which keeps its URL.
- `formatSitemapXml`: `changefreq` and `priority` are escaped like `loc`.
- CHANGELOG entry under `## Unreleased`.

## Decisions (auto)
- Drop the bad field, keep the entry: the path is valid, so the page still belongs in the sitemap; the optional
  fields are hints a crawler can do without.
- The log names the entry's path and the field, not the rejected value, so a log line stays one short line.

## Notes
- research skipped: two files read in full; the checks mirror the options schema's field rules.
- frame skipped: a review finding names the behaviour.
