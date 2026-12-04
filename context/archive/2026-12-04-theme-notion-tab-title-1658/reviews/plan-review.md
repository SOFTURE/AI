# Plan review: theme-notion-tab-title-1658

Verdict: approve. The prop is the narrowest thing that meets the issue: typed, optional, and React drops an
undefined `title`, so the markup of every existing tab stays byte for byte, which the pinned single-tab test proves.
Passing it to `linkComponent` through the props type keeps a router link (`next/link` forwards it to the `a`)
working without a wrapper. No visual change, so no baseline or fixture churn. Watch: the `TabBarLinkComponent` type
must gain `title` or a typed custom link would not accept it; README must list it among the props a `linkComponent`
receives.
