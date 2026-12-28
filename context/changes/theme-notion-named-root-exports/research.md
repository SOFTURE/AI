# Research: theme-notion-named-root-exports

## Findings
- `src/index.ts` has 38 `export * from "./ui/<name>.js"` lines (every file under `src/ui/` except the helpers already
  named: `switch-thumb`, `tabs-variants`); 26 of those modules start with `"use client"`.
- The `./ui/*` modules export values only (components, `*Variants` cva functions, `useSidebar`, sidebar state
  helpers); none exports a type, so the named lists carry no `type` entries today. A future type export must still be
  named, which the guard test checks through the TypeScript checker (`getExportsOfModule`), not only at run time.
- `tests/index.test.ts` already checks at run time that every value of each ui file is reachable from the root; it
  cannot see a star re-export or a missing type export.
- The repo tests already use the `typescript` compiler API from tests (`tests/inventory.test.ts`).
- Turbopack and webpack treat a named re-export of a client module as a reference to that module only when the name
  is used; a star re-export forces the whole module into the client manifest of the importing server graph (the
  issue's measurement on the installed `dist/index.js` confirms the effect).

## Conclusion
Generate the named lists from the modules' own exports (sorted, values and types), replace the 38 star lines, add two
tests in `tests/index.test.ts` (no `export *` in the entry; every export of every module the entry names is exported
from the entry, types included), and a README paragraph on why the entry names its exports.
