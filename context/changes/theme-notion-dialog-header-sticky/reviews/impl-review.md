# Implementation review: theme-notion-dialog-header-sticky

Verdict: approve. The diff matches the plan: `DialogHeader sticky` with the issue's classes plus `pr-12`,
`row-start-1 col-start-1` and `peer/dialog-header`, and the close button's `peer-data-[sticky=true]/dialog-header:`
classes, with the upstream deltas, tests, gallery case, fixture, visual baselines, README and CHANGELOG. Every new close
button class sits behind the peer variant, so a dialog without a sticky header renders as before: the existing
baselines, `gallery.png` included, did not change. The one deviation from the plan is recorded in Progress: `h-0` left
the default close button with no hit area (Chromium could not click it), so it is `h-4` with `-mb-6`, and a click at
scroll end now closes the dialog at 1280 and 390 px. Chromium measured header, close button and footer in `form` and
`lg`, both close button sizes, at three scroll positions. The peer variant needs the header to be a direct earlier
sibling of the close button, which the README states. No Polish outside dictionaries; no new dependency; no export
change beyond the new prop.
