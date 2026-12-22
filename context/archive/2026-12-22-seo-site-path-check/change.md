---
change_id: seo-site-path-check
title: "seo: a path on the site is refused when the URL parser would read it as another host"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Every place that accepts "a path on the site" (options, `buildCanonicalUrl`, sitemap contributor entries) must refuse
a value that the URL parser resolves to another host. Only a leading `//` is refused today; a backslash or a control
character after the first `/` can do the same.

## Context
- The check is written three times: `pathSchema` in `options.ts`, `buildCanonicalUrl` in `settings.ts`, `isSitePath`
  in `sitemap.ts`.
- `pwa`'s `isSameOriginPath` refuses `/\` and control characters for the same reason.
- `createPageMarkdown` keys its cache by the requested path; `/x//` and `/x///` are separate keys for one page.

## Scope
- One `isSitePath` in `src/site-path.ts`: starts with `/`, not `//`, no backslash, no space or control character;
  used by all three places. The options hint says so.
- `createPageMarkdown` leaves a path ending in more than one `/` to the page.
- CHANGELOG `## 0.2.10`, version bump.

## Decisions (auto)
- Refuse a backslash anywhere, not only after the first `/`: a path the app writes never needs one, and one rule is
  easier to reason about than the parser's.

## Notes
- research skipped: three call sites read in full; the rule mirrors pwa's.
- frame skipped: a review finding names the behaviour.
