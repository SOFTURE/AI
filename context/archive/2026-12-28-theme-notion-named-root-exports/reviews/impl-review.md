---
change_id: theme-notion-named-root-exports
verdict: approved
---

# Implementation review: theme-notion-named-root-exports

Reviewed commit cad94ed against plan.md and issue #2123.

- Fix: the 38 `export * from "./ui/<name>.js"` lines of `src/index.ts` are named lists generated from each module's
  own exports (TypeScript checker), sorted; the other lines are untouched. The `ui` modules export values only, so
  no `type` entries were needed.
- Same public names: the run-time test (every value of every ui file is on the root) and the new checker test
  (every export of every named ui module, types included) both pass; removing one name turns both red.
- Guard: a new test fails on any export declaration without a named clause in the entry; it was red with the 38
  star lines.
- Compositions and `./lib` helpers keep internal exports on purpose (`BackLayerScope`, `FoldRowSummaryProps`), so the
  checker test covers `./ui/*` only, as the issue asks.
- README paragraph and CHANGELOG 0.68.2; patch bump (no API change). No visual change, so no NOTION · Design System
  artifact update.

Verdict: approved, no changes.
