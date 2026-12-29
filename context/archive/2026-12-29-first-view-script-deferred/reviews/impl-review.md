# Implementation review: first-view-script-deferred

Verdict: approve (autonomous, `--auto`).

## Against the plan
- Phases 1 to 4 as planned. Two shapes differ from the plan's file list, inside its intent: the toasts' queue is a
  plain module (`deferred/toast-store.ts`) beside the client component (`deferred/DeferredToaster.tsx`), because the
  repository holds that a client module exports only components and hooks; and `SidebarProvider` keeps a fragment
  where the provider stood, so the delta from the pinned upstream file is two lines instead of a re-indented block.
- `DeferredToaster` is not a gallery case: it draws nothing by itself, and a new case would move the gallery's
  full-page baselines. The inventory test names it as the one component that renders nothing by itself.

## Findings
1. Warning, checked: wrapping a menu button in its tooltip remounts it. The store notes the focused menu button's
   place and focuses the button at that place after a flushed swap; the test asserts a different node holds the focus.
2. Warning, checked: sonner drops a toast fired before its stack subscribed. The replay runs in the effect of a
   sibling after `Toaster`; three tests fire before the load (one before any toaster mounted) and read the toasts.
3. Warning, accepted: an app that wraps the theme's `Tooltip` in Radix's own provider gets the theme's default
   provider nested inside. Named in the changelog's Migrate line.
4. Warning, accepted: `csp-client` names zod's global object. security pins zod ^4.6.7, and the test that parses
   with the real zod under a throwing `Function` fails if a later zod stops reading it.
5. Suggestion, accepted: a failed load of either part is silent and retried by the next request or mount; the menu
   works without labels and the toasts keep waiting. No error is shown for a label.
6. Checked: the ui entry's names before and after are the same 382 (TypeScript's export list of the entry, compared
   byte for byte); the new entry test fails when a name of a whole client module is dropped (seen with
   `getSubmitLabel` removed).

## Tests
- New: `tests/behaviour/sidebar-tooltip.test.tsx` (8), `tests/behaviour/deferred-toast.test.tsx` (7), three in
  `modules/security/src/csp-client.test.ts`, `tests/repo/client-star-exports.test.ts` (2, seen red on 24 stars of
  `foundation/ui`), `foundation/ui/tests/entry-exports.test.ts` (2).
- The theme's suite 2,018 passed; typecheck and lint clean.
- An adopting app's production build with the built packages: Radix tooltip and sonner left every screen's first
  view, the positioning library stays only on the five screens that draw a select, popover or menu, zod's core left
  the six screens outside its panel. Lightest panel screens 27.5 KB less gzipped script, the heaviest 12 to 18 KB,
  sign-in 5.2 KB, the OAuth consent 11.5 KB.
