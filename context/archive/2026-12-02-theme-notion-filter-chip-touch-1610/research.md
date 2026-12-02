---
change_id: theme-notion-filter-chip-touch-1610
---

# Research

## Facts
- `themes/theme-notion/src/notion/FilterChip.tsx`: one `PILL_CLASS` (`h-6 ... px-2`) shared by `FilterChip` and
  `FilterChipAdd`; no size prop.
- `TabBar` (`size?: "default" | "touch"`, `data-size="touch"`, `h-touch-target min-w-touch-target px-3`) and `FoldRow`
  (`size="touch"` gives `min-h-touch-target`) are the existing touch sizes; both apply at every width, and the TabBar
  docs tell apps to undo it from `md` up with their own class.
- The token `touch-target` is 44 px in the theme css; the issue's workaround is `max-md:h-touch-target max-md:px-3`.
- `tests/fixtures/notion-slots.json` and the gallery baselines record the default pills; a default that stays the same
  leaves them untouched.

## Options
1. `size="touch"` that applies only below `md` (the issue's ask). Default unchanged.
2. Make the phone height the default. Changes every app's toolbar at once; rejected.

Recommendation: option 1.
