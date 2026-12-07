# Research: theme-notion-copy-button-failed-1688

## Findings
- `themes/theme-notion/src/notion/CopyButton.tsx` (client module): on a missing `navigator.clipboard` it returns
  early, on a rejected `writeText` it sets `isCopied(false)`; nothing visible changes and the live region keeps
  "Copy", so a refused write is silent. `onCopied` fires only after a success.
- `foundation/ui/src/ui/copy-button.tsx` models the outcome as `CopyOutcome = "copied" | "failed"`, `onCopy(outcome)`,
  `isIconOnly` (an `IconButton` named by the current label), a failed label "Copy failed" and `data-copy-state`. Its
  hand-copy field is a `@softure-ai/ui` choice; the theme's README already asks the app to keep the value visible
  beside the button (a `CodeBlock`), so the theme does not need the field.
- The button's name comes from a `<span aria-live="polite">` inside the button. For the icon-only form, the same
  span made visually hidden (`sr-only`) keeps the name equal to the current label and still announces changes, with
  no `aria-label` (axe `label-content-name-mismatch` stays quiet, as noted for the gallery).
- Button sizes: `icon` (28 px), `icon-touch` and `icon-touch-compact` (44 px below `md`). The icon-only form defaults
  to `icon`; an app passes `icon-touch-compact` for a phone row.
- `lucide-react` has `CopyX` (a copy icon with a cross) for the failed state.
- The theme ships `Toaster` (`src/ui/sonner.tsx`, styled with `--popover` / `--border` / `--radius-lg`) and depends on
  `sonner ^2.0.8`, but does not export `toast`. Sonner keeps its toasts in a module-level store, so `toast` must come
  from the same `sonner` copy as the `Toaster`; re-exporting it from the theme root guarantees that.
- `tests/repo/themes.test.ts` forbids non-component value exports from `"use client"` modules; the re-export of
  `toast` goes in the plain `src/index.ts` (sonner's own bundle carries `"use client"`).
- `src/messages/en.ts` has `copy: { copy, copied }`; the message-layer test lists every key. The README "Copy" list
  names `CopyButton label copiedLabel`.
- The artifact NOTION · Design System bundles theme-notion and already exposes `toast`; its `CopyButton` module needs
  the new behaviour.
- PR #1689 (theme-notion 0.57.0) is open in another project: the release of this change must not take 0.57.0 while it
  is unmerged.
