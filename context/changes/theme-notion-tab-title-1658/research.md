# Research: theme-notion-tab-title-1658

## Current state
- `themes/theme-notion/src/notion/TabBar.tsx`: `TabBarItem<Key>` (`key`, `label`, `href`, `icon?`, `count?`,
  `status?`); every tab renders `<Link href className data-tab data-size aria-current>`, `Link` being
  `linkComponent` or `"a"`. `TabBarLinkComponent` is `ElementType<{ href; className?; children?; "data-tab"?;
  "data-size"?; "aria-current"? }>`.
- `tests/notion/TabBar.test.tsx` pins the exact markup of a single tab and checks the props reaching a
  `linkComponent`.
- README documents `linkComponent`'s props (line ~197); the gallery has TabBar cases.

## Findings
- React renders `title={undefined}` as no attribute, so passing `title={tab.title}` always keeps the markup of a tab
  without it unchanged, also through `linkComponent` (an `a` spreading its props, or `next/link`, which forwards
  unknown props to the `a`).
- The accessible name stays the label (plus count and status): `title` is only the accessible description when it
  differs from the name, which is what a full name for a short label is. No message-layer copy is involved: the
  text comes from the app.
- No visual change (a native tooltip is drawn by the browser), so no gallery baseline or class fixture changes.

## Options
1. `title?: string` on `TabBarItem`, passed as `title` to the link (the issue's proposal).
2. A generic `linkProps` bag per tab: wider than the need, and a loose bag of attributes.

Recommendation: option 1.
