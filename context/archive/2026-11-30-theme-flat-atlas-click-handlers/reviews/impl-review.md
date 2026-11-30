# Implementation review: theme-flat-atlas-click-handlers

Verdict: approve. The diff matches the plan: `CountryChip` switches its root to a `<button type="button">` only when
`onClick` is set, so every existing chip keeps its markup and server rendering; the button keeps `data-slot` and
`data-status`, so the planned dashed look and app styles still apply, and the flag stays `aria-hidden`, so the name is
the code and the country. `WorldMap` adds one `onClick` on the inner layer that reuses the `closest("path[data-id]")`
lookup of the hover tag; the tests prove a click on Poland returns `"616"` and that the sea, the id-less shapes and a
pin call nothing. `cursor-pointer` is added only to shapes with an id and only while the handler is set. The new
classes are in the compiled-CSS test. README and CHANGELOG describe both props and name the `data-*` attributes as
styling hooks. No Polish outside dictionaries; no new dependency; no change for an app that passes neither prop.
