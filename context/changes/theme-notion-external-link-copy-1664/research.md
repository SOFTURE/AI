# Research: theme-notion-external-link-copy-1664

## Current state
- `themes/theme-notion/src/notion/ExternalLink.tsx` (plain module, no `"use client"`): `describeExternalLink(target)`
  reads `en.externalLink`; `ExternalTextLink` renders `<span className="sr-only"> (hint)</span>` and has
  `text-foreground` in its classes.
- `src/notion/List.tsx` (`ListEntry`, plain module) renders the same hint span for `external`.
- The theme has no locale provider: other components take `messages` / `locale` per instance.
- `tests/repo/themes.test.ts`: a file that creates a context or a `.tsx` that calls a hook must be `"use client"`, and
  a client module exports only components and hooks (#770, #1005).
- The gallery's ExternalTextLink case sits inside a `text-muted-foreground` paragraph; the link is foreground there today.

## Findings
- Both components are Server Components today. Reading a context inside them would force them to the client, and
  `ListEntry` takes `linkComponent` (a function) and render slots, which a Server Component cannot pass to a client one.
- Only the hint span needs the copy. A small client component that renders that span from the context keeps both
  components server-safe: a Server Component can render a client component with serialisable props (`label`, `hint`).
- Inheriting the colour: outside toned text the link inherits the body's `foreground`, so plain prose looks the same;
  in muted or toned text the link keeps the line's colour. The gallery baseline moves (muted paragraph).

## Options
1. `ExternalLinkProvider` + a client `ExternalLinkHint` span; `describeExternalLink(target, messages?)`.
2. A theme-wide `NotionMessagesProvider` for every component: wider than the need, and each component would need its
   own client island.
3. Document `hint` per link only: what the issue says is the burden.

Recommendation: option 1; `text-inherit` by default (the issue's first choice).
