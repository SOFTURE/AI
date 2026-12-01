# Research: pwa-pull-to-refresh

## Findings
- `modules/pwa/src/react/`: `device.ts` has `isInstalledApp` (`display-mode: standalone` or iOS
  `navigator.standalone`); `watch-service-worker.ts` is the pattern for a framework-free controller that a hook wraps
  (`use-service-worker-update.ts`), unit-tested with fakes in `tests/`.
- `modules/pwa/src/messages/en.ts`: the English copy, keyed like the theme components' props (`update`, `install`,
  `launch`).
- `themes/theme-notion/src/notion/UpdatePrompt.tsx`, `InstallBar.tsx`, `TopLoadingBar.tsx`: the PWA-facing theme
  parts; fixed, `pointer-events-none` roots, safe-area padding, a polite `status`, copy as props, `data-slot` roots,
  each with a test in `tests/notion/` and an isolated gallery case in `tests/gallery/cases.tsx`. `tests/inventory.test.ts`
  requires every composition to be exported, named in the README and present in the gallery.
- Browsers: Chrome on Android disables its own pull-to-refresh in `standalone`; iOS standalone has none either and
  rubber-bands the page instead. A `touchmove` listener registered with `{ passive: false }` can `preventDefault()` the
  page's own overscroll while the pull is shown. Radix marks a scroll-locked body with `data-scroll-locked` and its
  dialogs with `role="dialog"`.

## Options
1. Gesture in `@softure-ai/pwa/react` (controller + hook), indicator in theme-notion. Same split as the update flow;
   a theme on `@softure-ai/ui` can draw its own indicator later.
2. One theme-notion component that listens itself. Mixes device logic into the theme and cannot be reused by another
   theme.

Recommendation: option 1.
