# Research: ui-mini-progress-name

## Findings
- `MiniProgress` (`foundation/ui/src/ui/progress-bar.tsx`) renders `role="progressbar"` with `aria-valuenow` and an
  `aria-valuetext` from a string label; both label copies are `aria-hidden`. Value text is not a name, so without
  `aria-label`/`aria-labelledby` the bar has no accessible name.
- Callers in the repository: ui's own tests (`tests/app-components-960.test.tsx`, two renders without a name),
  theme-flat-paint's `tests/app-look.test.tsx` (one render without a name). No source file of any package renders it;
  theme-flat-paint only exports a `classNames` look for it. theme-notion's `MiniProgress` is its own component.
- `Tabs` (`foundation/ui/src/ui/tabs.tsx`) mounts a panel only when selected or `isAlwaysMounted`, yet every tab
  carries `aria-controls`; `tests/adoption-gaps-252.test.tsx` covers the selected tab's pairing only.
- `ui` 0.3.12 is current; dependents pin `^0.3`, so the release is a patch.

## Options
1. Union type requiring one of the two ARIA naming props: compile-time guarantee, but breaks callers on a patch.
2. A default name from the package copy, overridable by `messages` (chosen): non-breaking, every bar named.
