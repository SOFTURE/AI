---
change_id: seo-markdown-bad-canonical
title: "seo: a page's unreadable canonical link or body no longer fails the Markdown answer"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-3pu57l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A page asked for as Markdown must never turn into a server error. Today a canonical link that cannot be resolved as a
URL, or a page body that fails to read, rejects `createPageMarkdown`'s answer instead of leaving the request to the
page.

## Context
- `htmlToMarkdown`'s frontmatter resolves the canonical link against the origin or the page URL.
- `createPageMarkdown` reports a failing `isPagePath` or render through `onError` and answers `null`; reading and
  converting the rendered page is not guarded the same way.

## Scope
- `htmlToMarkdown`: a canonical link that does not parse against the base falls back to the given URL.
- `createPageMarkdown`: a failure while reading or converting the page is reported through `onError` and answers
  `null`.
- CHANGELOG entry under `## Unreleased`.
- Out of scope: the sitemap entry checks (their own change, `seo-sitemap-entry-checks`).

## Decisions (auto)
- Fall back to the given URL, not drop the frontmatter: the URL the proxy passes is the page's canonical address.

## Notes
- research skipped: two call sites read in full; the fix is a guard on each.
- frame skipped: a review finding names the behaviour.
