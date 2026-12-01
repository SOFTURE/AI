# Plan review: theme-notion-tabbar-link-component

Verdict: approve. The prop mirrors `ListEntry`'s existing `linkComponent`, defaults to `a` so the current markup is
byte-identical (the exact-string test guards it), and keeps every attribute the strip scroll and the app's checks
read. A separate type is right because the tab link carries `data-tab`, `data-size` and `aria-current`, which
`ListEntryLinkComponent` does not declare. The strip scroll's `a[data-tab]` selector still matches a router link,
which renders an `a`. A minor release fits a new optional prop.
