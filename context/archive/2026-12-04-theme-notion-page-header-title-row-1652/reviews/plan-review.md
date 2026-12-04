# Plan review: theme-notion-page-header-title-row-1652

Verdict: approve. Keeping the DOM order and moving the actions by a grid from md is the only way that keeps them
under the description on a phone without rendering them twice. The h1's row is computable in the component, so the
placement needs no knowledge of the app's markup, which is the point of the issue. `md:*:col-span-full` covers any
number of `children`; the h1 and the actions need the important suffix to beat it. Watch: `minmax(0,1fr)` (not `1fr`)
so a long title wraps; the default markup changes only by the new `data-slot`, so the pinned-markup tests and the
fixture need that one update; the artifact's css must gain the grid classes.
