---
change_id: theme-notion-dialog-inset-size
verdict: approved
---

# Plan review

The plan covers every ask of #1822: full screen below `lg`, a fifth of the window free on every side from `lg`, and
`full`'s column, safe-area borders and bottom footer kept, by sharing `full`'s class string. The `lg:` classes are the
app's own tested override, so the app can drop its constant. `inset` avoids a clash with the theme's `Sheet`; the
decision is recorded. Evidence is measured in a browser, not only on class names. A minor fits: a new value of an
existing union.

Verdict: approved.
