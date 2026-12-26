# Research: ui-first-rows

## Where it goes
- `@softure-ai/ui`, next to `packColumns` and `RetainedSlot` (`src/ui/`, the "Client boundary" group of the README).
  The hook needs `"use client"`; the spacer has no hooks, so it is server-safe in a file of its own.

## React 19 behaviour the hook relies on
- `useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)`: the server render and the hydrating render read
  `getServerSnapshot`; when the client snapshot differs after hydration React re-renders synchronously, with no
  recoverable error. So "restore" can be read from the browser without a mismatch.
- `useEffect` runs after the first paint of a non-blocking render; a `startTransition` state update there draws the
  rest without blocking input.

## Back and forward
- On a traversal the browser restores the scroll position as soon as the screen is there; a list missing its lower
  rows is too short, so the position is lost. The list must be whole on its first render.
- `history.state` already points at the target entry when `popstate` fires, before the router renders the screen
  (the Next.js app router renders a restored screen in a transition after its own `popstate` handler). A listener on
  `window` in the capture phase runs before it.
- A tap navigation renders the new screen before the router pushes its entry, so during that render `history.state`
  is still the old entry's. The "came back" flag therefore has to be cleared by the start of any other navigation:
  every tap or key press (`pointerdown`, `keydown`) starts one, so they clear it.
- A whole-document reload or traversal (`performance.getEntriesByType("navigation")[0].type` is `reload` or
  `back_forward`) keeps `history.state` too; a marked entry there also draws all rows (after hydration, through the
  client snapshot).
- Next.js patches `history.replaceState`: data that carries its `__NA` key passes through untouched, and without a
  URL no router action runs. Writing `{ ...history.state, [mark]: true }` keeps the router's state.
