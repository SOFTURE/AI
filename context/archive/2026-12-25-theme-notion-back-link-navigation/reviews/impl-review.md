# Implementation review: theme-notion-back-link-navigation

Verdict: approved with one fix applied during implementation.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Critical | Nested stale entries: the stack's own step over the first one landed on the second and stopped there, one extra back. | Applied: the swallowed `popstate` also steps over a stale entry. Unit and happy-dom nested tests. |
| 2 | Warning | The shuffled happy-dom tests share one window history; a link test that ends on the new page leaves the next test above a stale entry. | Applied: each link test ends back on its starting page. |

Plan drift: none. Tests freeze the link case for a sheet and nested windows, one back after it, the note's expiry and
one-step scope, a reload's entry, and an outside link.
