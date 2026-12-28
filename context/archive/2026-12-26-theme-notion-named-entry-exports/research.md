# Research: theme-notion-named-entry-exports

- `themes/theme-notion/src/index.ts`: 38 `export * from "./ui/<name>.js"` lines; 26 of those modules start with
  `"use client"`. Everything else in the entry is a named re-export.
- Evidence of the cause (an adopting app, Next 16.4.5 production build, `next experimental-analyze export`): the
  page's chunk groups list every star re-exported client module as `render_dependent` of each panel page, while of
  the `notion/` client modules only the ones the page renders appear. The importer of each unused module is
  `dist/index.js [app-rsc]`. `experimental.optimizePackageImports` for the package changed nothing under Turbopack.
- With the stars replaced by named re-exports in the installed `dist/index.js`: the lightest screen 311.8 to
  269.6 KB gzip, every panel screen 22 to 42 KB less, the raw first scripts 996 to 789 KB.
- The `ui` modules export values only (no types), so the named lists are value names. `Object.keys` of the entry is
  the same 340 names before and after.
- `tests/index.test.ts` already checks that every value of every `ui/*.tsx` file is in the entry; the three plain
  helper files (`sidebar-state.ts`, `switch-thumb.ts`, `tabs-variants.ts`) are not covered by it.
- Other star re-exports in entries: `foundation/ui` (two, of its own index files) and `modules/agent-ready` (one);
  out of scope, named in the issue.
