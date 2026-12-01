# Implementation review: theme-notion-tabbar-link-component

Verdict: approve. `TabBar` renders each tab through `linkComponent` (default `"a"`) with exactly the props it passed
before, so the default markup is byte-identical (the exact-string test still passes) and the strip scroll's
`a[data-tab]` lookup works for any link that renders an `a`. `TabBarLinkComponent` declares `data-tab`,
`data-size` and `aria-current` so a typed router link is checked against what it receives; it is exported from the
package root. The new test asserts every tab goes through the component with `href`, `className`, `data-tab`,
`data-size` and `aria-current` only on the current tab. README and CHANGELOG `Unreleased` describe the prop. No
findings.
