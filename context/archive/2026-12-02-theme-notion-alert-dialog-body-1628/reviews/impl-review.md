# Implementation review: theme-notion-alert-dialog-body-1628

Verdict: approve. The diff matches the plan: `AlertDialogBody` is a `div` with `data-slot="alert-dialog-body"` and
`-mx-6 -my-1 min-h-0 flex-1 overflow-y-auto px-6 py-1`, the app's `className` merged last; `AlertDialogContent` gains
the three `has-data-[slot=alert-dialog-body]:` classes (flex, column, height cap) on top of its base `grid`, before the
app's `className`; the header and the footer gain `shrink-0`. Checked cases: an alert without a body keeps `grid` and
no height cap or overflow (unit test), and its gallery baselines are unchanged; with a body the alert is capped at the
viewport minus 32 px on desktop and phone, the body scrolls to its end, and the title and the footer do not move
(Chromium); the `sm` size keeps its 2-column footer since only `shrink-0` was added. Focus rings of buttons in the list
are not clipped thanks to the zero-net `-my-1 py-1` and `-mx-6 px-6` bleed. The upstream guard lists the five changed
spots with one reason; axe is clean on the new case and only its four baselines were added. README, CHANGELOG
`Unreleased` (with the migration from the app's wrapper) and the Design System artifact (v132-133) follow.
