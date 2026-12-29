# Plan review: first-view-script-deferred

Verdict: approved, six findings, all decided.

1. (Critical) Removing `TooltipProvider` from `SidebarProvider` breaks every `Tooltip` an app renders inside the
   sidebar's tree without a provider of its own (Radix throws). Applied: phase 1 makes `Tooltip` provide for itself
   when the theme's provider is absent, with a test.
2. (Warning) Always nesting a provider in `Tooltip` would reset an app's `delayDuration`. Applied: a context of the
   theme marks a provider above; a test holds an outer delay.
3. (Warning) The swap to the wrapped button remounts it; a keyboard user who collapses the sidebar with the shortcut
   while a menu button is focused would lose the focus. Applied: the store carries the focus over; tested.
4. (Warning) Sonner's `Toaster` subscribes in an effect and does not replay earlier toasts, so a replay before its
   effect ran is lost. Applied: the replay runs in the effect of a sibling rendered after `Toaster`; the test fires
   before the load and asserts the toast's text in the document.
5. (Warning) Writing zod's global object by name depends on zod keeping it. Accepted: the package pins zod ^4.6.7,
   the existing test parses with the real zod and fails if the flag stops working; the changelog names the coupling.
6. (Suggestion) Naming 30 modules' exports by hand invites a miss. Applied: generated from the modules, and a test
   compares the entry's names before and after.
