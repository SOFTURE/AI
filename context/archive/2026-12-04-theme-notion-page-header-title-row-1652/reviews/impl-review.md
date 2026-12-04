# Implementation review: theme-notion-page-header-title-row-1652

Verdict: approve. The placement is computed in the component (the h1's row is 1 + crumbs + icon), so an app no longer
depends on the header's markup. The grid only exists from md up and only with `"title-row"` and something to place;
the default markup changes by the new `data-slot` alone, which the pinned-markup tests and the fixture record.
`md:*:col-span-full` keeps any number of `children` and the description full width, and the important suffix on the
h1's and the actions' columns is what beats it (measured: the actions sit on the h1's row, centred on it).
`minmax(0,1fr)` lets a long title wrap left of the actions (measured at 800 px). README, CHANGELOG, the gallery case
and the artifact describe the same behaviour. No findings.
