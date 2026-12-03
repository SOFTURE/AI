# Plan review: theme-notion-tab-bar-status-1635

Verdict: approve. Status as data keeps the shapes and colours in the theme (the same icons and tones as `ResultBadge`)
and guarantees the accessible text, which is the point of the issue. `size-3.5!` is needed because the link's
`[&_svg]:size-4` would otherwise win; the plan names it. `current={null}` only needs the scroll effect guarded, and a
happy-dom test proves the edges are still marked. The sub level is a separate class string, so the top strip's
markup, pinned by existing tests and the fixture, stays unchanged. Watch: the touch class must still replace the sub
height through `cn`, the gallery baselines need the pinned Chromium, and the artifact's css must gain the new classes
(`h-6`, `size-3.5!`, `aria-[current=page]:bg-accent`, `sr-only`).
