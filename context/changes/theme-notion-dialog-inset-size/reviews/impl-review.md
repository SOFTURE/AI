---
change_id: theme-notion-dialog-inset-size
verdict: approved
---

# Implementation review

- `size="inset"` covers every ask of #1822: below `lg` it carries `full`'s whole class string (one condition for both,
  so they cannot drift), and from `lg` the app's own override (`lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto
  lg:rounded-xl`) gives a popup with 20% free on every side. `full` itself gains no class; a test pins that.
- Measured in Chromium, not only on class names: 1280 x 720 gives 256, 144, 768 x 432 with radius 10 px, and the sticky
  header and footer hold the dialog's edges at both scroll ends; the phone baselines are byte-identical to `full`'s.
- Upstream deltas chain on the `full` delta, the parity fixture adds only the new case, four baselines, README,
  CHANGELOG 0.64.0, the version and the lockfile line move together; the lockfile diff is the version alone.
- The artifact mirrors the package (bundle, css, types, Dialog card, new DialogInset card).

Verdict: approved.
