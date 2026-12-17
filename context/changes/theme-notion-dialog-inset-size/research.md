---
change_id: theme-notion-dialog-inset-size
---

# Research

- `src/ui/dialog.tsx`: `size="full"` is `top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0
  translate-y-0 flex-col overflow-y-auto rounded-none`, transparent borders as wide as `env(safe-area-inset-*)`,
  `sm:max-w-none` and `[&>[data-slot=dialog-footer]]:mt-auto` (archive `2026-12-11-theme-notion-dialog-full-size`).
- `lg` leaves a quarter of the viewport free from `lg` (`lg:max-w-1/2 lg:h-1/2`), centred by translate. Nothing leaves a
  fifth.
- The issue's app override on top of `full`: `lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl`.
  A fixed box with all four insets and auto width and height takes the space between them: 60% x 60%, no translate
  needed (`full` already sets `translate-*-0`). `lg:` rules are emitted inside a media query after the unprefixed ones,
  so `lg:inset-[20%]` wins over `top-0 left-0` and `lg:h-auto` over `h-dvh`. `cn` (`tailwind-merge`) keeps classes of
  different variants, so both stay in the class list.
- On a desktop `env(safe-area-inset-*)` is 0, so the borders stay 0 px; the sticky header, footer and close button
  offsets assume `p-6` and are unchanged.
- The tests in `tests/upstream.test.ts` apply `UI_DELTAS` in order, each `upstream` replaced once, so a new delta
  chains on the `full` one.
- The gallery (`tests/gallery/cases.tsx`) has `Dialog[size=full]`; the parity fixture `tests/fixtures/notion-slots.json`
  is regenerated with `UPDATE_FIXTURES=1`; visual baselines live under `visual/` for desktop and phone, light and dark.
