# Implementation review: ui-mini-progress-name

Verdict: approve.
- `MiniProgressName` is a union of the two ARIA naming props; `aria-label`/`aria-labelledby` are omitted from the
  spread HTML attributes so the union is the only source of their type. The `@ts-expect-error` test proves an unnamed
  bar no longer compiles; runtime tests cover a name from each prop.
- `Tabs` keeps the selected tab's pairing (existing test) and drops `aria-controls` from tabs with no panel in the
  document; an `isAlwaysMounted` tab keeps it and resolves to a real tabpanel.
- Every caller in the repository passes a name; no published source renders an unnamed bar, so the patch (0.3.13)
  breaks no package's range. CHANGELOG has a Migrate line.

## Rework (same day)
The required-name type was replaced by a default name from the `miniProgress.label` copy: the type would have broken
compiling callers on a patch. Approve: named bars render as before, an unnamed one gets "Progress" (overridable), and
a blank `aria-label` counts as no name. The stricter type is left for a later minor.
