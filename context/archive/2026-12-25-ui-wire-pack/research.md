# Research: ui-wire-pack

## Where it goes
- The issue proposes `@softure-ai/ui` (or `@softure-ai/core` for the packer). `ui` already depends on `core`, but a
  home in `core` would need a second release and a second import path for one feature. `ui` already ships pure
  helpers next to components (`amount.ts`, `query-href.ts`, `select-keys.ts`), so both helpers go to `src/ui/`.
- Client components in `src/ui` start with `"use client"` (`tabs.tsx`); server-safe ones do not (`tab-panels.tsx`,
  `deferred-render.tsx`). The packer is plain TypeScript and safe on both sides.

## Nearby parts
- `TabPanels` `isAlwaysMounted` keeps an inactive panel in the tree, hidden: the cost the issue removes (the panel's
  markup on every tab). `RetainedSlot` is the alternative for a panel the server renders only on its own tab; the
  README should point from one to the other.
- React 19 (`^19.0.0` peer, 19.3.1 in the tree): `<Context value>` works as a provider; setting state while rendering
  (the "adjust state on prop change" pattern) is supported and applies before the commit.

## Reference review
- `packRows` keys the legend by `JSON.stringify(identity)`: key order changes the key, so two equal identities with
  their keys in a different order get two legend entries. Still lossless, but not "compared by content".
- A row whose list field is not an array crashes in `for…of` with a generic error.
- `packColumns` takes the keys of the first row only: a key only a later row has is silently lost.
- `RetainedSlot` treats only `null`/`undefined` as "nothing sent": `{isOpen && <Form />}` passes `false`, which would
  render nothing and drop the kept form from view.
