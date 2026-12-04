# Implementation review: theme-notion-tab-title-1658

Verdict: approve. `TabBarItem.title` is typed and optional, rendered as `title` on the link and declared on
`TabBarLinkComponent`'s props, so a typed router link accepts it. React drops an undefined `title`, and the pinned
single-tab markup test passes unchanged, which proves a tab without it renders the same bytes. The new tests cover
the plain link, a custom `linkComponent` and the absence. The accessible name stays the label; the title is the
description. README, CHANGELOG `Unreleased` and the artifact (v143-144) describe the same behaviour. No findings.
