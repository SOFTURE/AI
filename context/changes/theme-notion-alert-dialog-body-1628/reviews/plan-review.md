# Plan review: theme-notion-alert-dialog-body-1628

Verdict: approve. The body part is opt-in through `has-data-[slot=alert-dialog-body]`, so every alert without one keeps
its grid and its classes only gain `shrink-0` on the header and the footer, which does nothing in a grid. Tailwind 4
emits variant utilities after the base ones, so the `has-…:flex` wins over `grid` only when a body is present. In the
column, `min-h-0 flex-1` lets the body shrink below its content and scroll, while `shrink-0` keeps the title and the
buttons whole, which meets the issue's "keeps header and footer in view" better than a sticky footer. The `size` prop
keeps meaning the width, so a small alert can scroll too. The bleed (`-mx-6 px-6`, `-my-1 py-1`) nets to zero, so the
gaps stay `gap-4`. The Chromium check covers the acceptance; the upstream guard needs the changed lines as deltas, the
inventory test needs the new export in a gallery case and the README, and only the new gallery case may add baselines.
