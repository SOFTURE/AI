---
change_id: theme-notion-named-entry-exports
verdict: approved
---

# Implementation review: theme-notion-named-entry-exports

Reviewed commit 6e00097 against plan.md and issue #2123.

- Fix: `src/index.ts` lists the exports of each of the 38 `ui` modules by name; no export declaration without a named
  clause is left, in the source or in the built `dist/index.js`.
- Public names unchanged: `Object.keys` of the entry gives the same 340 names before and after; the `ui` modules
  export no types, so no type name could be lost. The whole tree typechecks against the entry.
- Guards: the new test fails on any star re-export (it found 38 before the fix); the existing test covers every value
  of every `ui/*.tsx` file and the new one the three plain helper files, whose list is asserted exactly.
- Effect measured in an adopting app with the same rewrite of the installed entry: 311.8 to 269.6 KB of gzipped script
  on its lightest screen.
- No visual change, so no NOTION · Design System artifact update. CHANGELOG 0.68.2, README section, patch bump.

Verdict: approved, no changes.
