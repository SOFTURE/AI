# Plan review: theme-notion-filter-chip-touch-1610

Verdict: approve. A breakpoint-scoped `size="touch"` answers the issue exactly and leaves every default pill, the slot
fixture and the gallery baselines unchanged. Putting the touch classes after the pill class lets `max-md:h-touch-target`
win below `md` while `h-6` holds from `md` up; giving `FilterChipAdd` the same prop keeps one row height. `data-size`
follows `TabBar`. Watch: the classes must be in the theme's generated css (the file lives under `notion/`, which the
css scans), and the artifact's `bundle.css` needs the two `max-md` rules.
