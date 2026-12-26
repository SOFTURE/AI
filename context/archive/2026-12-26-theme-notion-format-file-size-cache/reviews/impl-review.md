---
change_id: theme-notion-format-file-size-cache
verdict: approved
---

# Implementation review: theme-notion-format-file-size-cache

Reviewed commit 5892cd9 against plan.md and issue #2115.

- Fix: `format-file-size.ts` keeps a module-level `Map` keyed by locale and unit; `getFormatter` builds each
  formatter once with the same options as before (bytes long, larger units short with one fraction digit). The module
  stays plain (no directive), so the #1005 server guarantee holds.
- Output unchanged: the existing output tests pass, and the new test compares 1,000 texts with those of the previous
  build of the module.
- Guard: the new test imports a fresh module, spies on `Intl.NumberFormat` and expects exactly 10 constructions for
  1,000 calls over 2 locales and 5 units; it failed with 1,000 before the fix.
- An invalid locale still throws `RangeError` from the constructor and nothing is cached.
- No visual change, so no NOTION · Design System artifact update. CHANGELOG 0.68.1, patch bump (no API change).

Verdict: approved, no changes.
