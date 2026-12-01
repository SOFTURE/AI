# Plan review: theme-notion-detail-row-tone

Verdict: approve. The field reuses the theme's existing `Tone` and `TONE_TEXT`, and `data-tone` mirrors `Stats`, so
apps and tests read one convention. Leaving the cell bare when no tone is given keeps today's markup byte-identical
(the existing exact-markup tests guard it). The `[&_a]:text-inherit` rule is scoped to toned cells only, so untoned
links keep whatever the app draws. `FoldRow` forwards `details` untouched, so it gains the field with no change. A
minor release fits a new optional field.
