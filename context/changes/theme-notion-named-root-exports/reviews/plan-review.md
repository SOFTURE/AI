---
change_id: theme-notion-named-root-exports
verdict: approved
---

# Plan review: theme-notion-named-root-exports

Verdict: approved (auto).

- Scope matches `change.md` and the three proposals of #2123; subpath entries, other themes and `@softure-ai/ui`
  stay out.
- Test (a) fails on the current entry, so the red step is real; test (b) guards future exports, types included,
  which the existing run-time test cannot see.
- Patch bump is right: the public names are unchanged, dependents' ranges unaffected.
