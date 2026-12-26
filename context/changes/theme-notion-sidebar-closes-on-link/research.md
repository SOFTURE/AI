# Research: theme-notion-sidebar-closes-on-link

## Findings
- `src/ui/sidebar.tsx` `Sidebar` renders `Sheet open={openMobile} onOpenChange={setOpenMobile}` on a phone. Nothing
  closes it on a link press; the README recipe for `Sidebar` shows none, `SheetMenu` documents `SheetClose asChild`.
- `Sheet` calls `useCloseOnBack(isOpen, …)`: an open sheet owns a history entry; on close `release()` goes back over
  it, unless a link press was noted within `LINK_NAVIGATION_MS` (then the entry is kept and stepped over later).
- The link press is noted by a document click listener in the capture phase (`isLinkNavigation`): main button, no
  modifier, `a[href]` without `download`, `_self` target, same origin. It does not compare the URL with the current one.
- A router given the current address does not push: Next's app router writes `replaceState` when the canonical URL
  equals `location.href` (hash included); with the click prevented nothing happens. The kept entry then sits on top of
  the page's own entry at the same address: the first Back only drops it.
- Sidebar close order for a router link: capture listener notes the press → the link's own `onClick` (router push,
  async) → a bubbling `onClick` on the sheet content sets `openMobile` false → the sheet's effect cleanup releases
  with the press noted → entry kept. Same order as the #2035 tests (`MenuWithLinks`).
- A link that differs only by hash makes the router (and the browser) push an entry, so it must stay a navigation:
  compare the whole URL, hash included.

## Options
- A: Sidebar closes its sheet in a bubbling click handler on its content using the same link test; prop
  `closeOnNavigate` (default true). Chosen.
- B: README only. Rejected: every app repeats the same wiring (the issue's first proposal is A).
