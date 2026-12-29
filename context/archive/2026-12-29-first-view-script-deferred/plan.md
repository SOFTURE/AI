# Plan: first-view-script-deferred

Approach: each cost moves behind a dynamic import that starts when the thing is first needed, with a small eager
part that keeps the public names; the zod flag is written where zod reads it; the star re-exports over client modules
are named and a repository test refuses new ones.

## Phase 1: The sidebar's tooltip loads with the first collapsed desk sidebar (TDD)
**Discipline:** TDD.
- `themes/theme-notion/src/deferred/sidebar-menu-tooltip.tsx` (`"use client"`, the lazy part): wraps a menu button in
  `TooltipProvider delayDuration={0}`, `Tooltip`, `TooltipTrigger asChild`, `TooltipContent` exactly as
  `SidebarMenuButton` does today.
- `themes/theme-notion/src/deferred/sidebar-tooltip-store.ts`: `requestSidebarTooltip()` starts the import once;
  `useSidebarTooltip()` (`useSyncExternalStore`) gives the loaded component or null. When the module arrives the
  buttons re-render wrapped, which remounts them once: the store notes which menu button held the focus and gives it
  back after the swap.
- `themes/theme-notion/src/ui/sidebar.tsx`: `SidebarProvider` renders no `TooltipProvider`; `SidebarMenuButton` with a
  `tooltip` asks for the module when the sidebar is collapsed on a desk and renders the plain button until it is there.
- `themes/theme-notion/src/ui/tooltip.tsx`: `Tooltip` provides for itself when no `TooltipProvider` of the theme is
  above it (a context of the theme marks one), so a `Tooltip` that relied on the sidebar's provider keeps working and
  an app's own provider keeps its delay.
- Tests (`tests/behaviour/`): expanded sidebar: no tooltip module requested, the button is not a tooltip trigger;
  collapsed: after the load a hover shows the label, the focused button keeps the focus through the swap; a `Tooltip`
  with no provider renders; inside a provider with a delay it does not open at once.

## Phase 2: Toasts that load the stack on the first toast (TDD)
**Discipline:** TDD.
- `themes/theme-notion/src/deferred/toast.tsx` (`"use client"`): `DeferredToaster` (the props of `Toaster`) renders
  nothing until a toast is asked, then loads `deferred/toast-stack.tsx` (the theme's `Toaster` and sonner's `toast`)
  and renders it; `deferredToast(message, options?)` with `.success`, `.error`, `.info`, `.warning`: queued until the
  stack has mounted and subscribed (an effect of a sibling after `Toaster`), then replayed in order; later calls go
  straight to sonner. A call with no `DeferredToaster` mounted waits for one. Unmounting the toaster makes later calls
  queue again.
- `Toaster` and `toast` stay exported and unchanged.
- Tests: a toast before the load is shown after it; two keep their order; a toast after the load shows at once; no
  sonner module is imported before the first toast (the dynamic import is counted); kinds map to sonner's kinds;
  unmount then mount replays what was asked in between.

## Phase 3: `csp-client` without zod (TDD)
- `modules/security/src/csp-client.ts`: sets `jitless` on `globalThis.__zod_globalConfig` (created when missing,
  the object zod 4.6 adopts with `??=`), no import of zod. The existing tests hold the behaviour (the flag, the
  server left alone, no `Function` probe on a parse); a new one reads the module's source: no import of zod; and one
  loads the module before zod is first imported and after.

## Phase 4: No star over a client module (TDD)
- `tests/repo/client-star-exports.test.ts`: over every workspace package's `src`, a `export * from "./x"` whose
  target file starts with `"use client"` fails, naming file and line.
- `foundation/ui/src/ui/index.ts`: the 30 client modules re-exported by name (types with `type`), generated from the
  modules' exports and checked by a test that the entry's names equal the old set (snapshot of names taken before).

## Phase 5: Docs, changelogs, versions
- README of the theme ("Toasts", the sidebar's tooltip, "Imports from Server Components"), security README (the
  `CspCompat` paragraph), CHANGELOGs with Migrate lines; versions through `release:version` after the merge.

## Decisions (auto)
- The tooltip loads on the first collapsed desk sidebar, not on the first hover: the label is there before a pointer
  can reach a button, so no first label is late.
- One remount of the menu buttons when the module arrives is accepted; the focus is carried over. A design with no
  remount needs a tooltip not built on Radix's trigger, which would change its look and its hover rules.
- New names for the deferred toasts instead of changing `toast`: sonner's `toast` returns an id synchronously and
  has `promise`, `dismiss` and `custom`; a queue cannot keep that contract. Apps choose per layout.
- The deferred modules live in `src/deferred/`, outside `ui/` and `notion/`, whose files are inventoried as
  components and scanned for classes; they add no class of their own.
- `Tooltip` self-provides through a context of the theme instead of always nesting a provider, so an app's
  `delayDuration` is not reset.

## Progress

### Phase 1: The sidebar's tooltip loads with the first collapsed desk sidebar
- [x] 1.1 Behaviour tests red, then green: `tests/behaviour/sidebar-tooltip.test.tsx`, 8 passed (first run 5 failed on the marker the test read; the code was right, the trigger keeps the button's own `data-slot`) (1610390)
- [x] 1.2 The theme's whole suite green, 2,018 tests; the upstream guard lists the sidebar's and the tooltip's deltas; the gallery cases are unchanged, so the visual baselines are CI's to confirm (`themes.yml`) (1610390)

### Phase 2: Toasts that load the stack on the first toast
- [x] 2.1 Behaviour tests green: `tests/behaviour/deferred-toast.test.tsx`, 7 passed (1610390)

### Phase 3: `csp-client` without zod
- [x] 3.1 `modules/security/src/csp-client.test.ts` 7 passed: no import in the source, zod's own `config()` reads the flag, a later zod adopts it, no `Function` probe on a parse (1610390)

### Phase 4: No star over a client module
- [x] 4.1 `tests/repo/client-star-exports.test.ts` red on 24 stars of `foundation/ui/src/ui/index.ts`, green after; the entry's 382 names unchanged (1610390)

### Phase 5: Docs, changelogs, versions
- [x] 5.1 READMEs (theme "What loads when first needed", security's `CspCompat` paragraph) and three CHANGELOGs (1610390)
- [x] 5.2 Gates: `npm run typecheck`, `npm run lint` clean; `npx vitest run themes/theme-notion foundation/ui modules/security tests/repo` green except `tests/repo/deploy-workflows.test.ts`, which needs `ssh-keygen` the session's container lacks (not touched by this change; CI runs it)
- [x] 5.3 An adopting app's production build with the built packages: tooltip and sonner out of every first view, zod's core out of the six screens outside the panel; 27.5 KB less on the lightest panel screens
