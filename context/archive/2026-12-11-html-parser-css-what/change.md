---
change_id: html-parser-css-what
title: "security, seo: published packages no longer pull css-what 6 (issue #1728)"
status: archived
roadmap_item: null
issue: 1728
branch: claude/project-thread-mb4019
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app running `npm audit` gets the three `css-what` 6 advisories (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
GHSA-9j36-46c5-8qff, fixed in 8.1.0) through `@softure-ai/security` and `@softure-ai/seo` (and through `seo`,
`@softure-ai/blog`): `node-html-parser` (9.x and 6.x, the latter under `node-html-markdown`) depends on `css-select@^5`,
which takes `css-what@^6`. This repository's `overrides` fix only its own lockfile, not the apps that install the
published packages. After this change the published packages resolve `css-what` >= 8.1.0 on their own.

## Context

- Issue #1728 (labels `security`, `pkg: security`, `pkg: seo`); its comments show apps working around it with
  `overrides` and suggest making the HTML parser optional in `@softure-ai/security`.
- `htmlToReadableText` (`modules/security/src/readable-text.ts`) and `htmlToMarkdown`
  (`modules/seo/src/server/html-to-markdown.ts`) are the only users of the parsers.
- `node-html-parser` 9.0.17 (latest) still takes `css-select@^5`; `node-html-markdown` 2.0.0 (latest) takes
  `node-html-parser@^6`.

## Constraints

- Public API and output of `htmlToReadableText` and `htmlToMarkdown` unchanged (existing tests stay as they are).
- Patch releases: dependents pin `^0.2` on both packages.
- No new advisory in the published dependency tree.

## Notes

- Frame skipped: the problem and the expected outcome are stated in the issue with evidence from three apps.

## Done

- `@softure-ai/security` 0.2.15 and `@softure-ai/seo` 0.2.6 parse with `htmlparser2` + `css-select` 7 (`css-what` 8.1);
  `seo` writes Markdown with its own serializer. `node-html-parser` and `node-html-markdown` removed.
- `tests/repo/published-overrides.test.ts`: no published package may need a root override to be safe.
