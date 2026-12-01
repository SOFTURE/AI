# Plan review: theme-notion-dialog-header-sticky

Verdict: approve. The addition is opt-in: every close button class is behind the `peer` variant of a header with
`data-sticky="true"`, so existing dialogs render the same, which the existing tests and the unchanged gallery
baselines must prove. The research measured why the close button needs its own treatment, and the grid-cell overlap
keeps it out of the layout; the `lg` flex column is the one layout where the cell trick does nothing, and the plan
covers it separately, so the Chromium evidence must include `lg`. The `peer` variant only matches when the header is
a direct earlier sibling of the close button, which is how every dialog in the theme is composed; README should say
so. The sticky offsets are tied to the content's `p-6`, as for the footer. The upstream guard needs the new lines
listed as deltas.
