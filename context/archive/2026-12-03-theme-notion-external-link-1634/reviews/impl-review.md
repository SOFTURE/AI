# Implementation review: theme-notion-external-link-1634

Verdict: approve. `external` is read only with `href`, so a row without it renders exactly as before: every earlier
slot in the parity fixture is unchanged and only the new `ListEntry[external]` case was added. The arrow keeps its
`aria-hidden` box; `*:size-4` on it (only for an external row) keeps an app's icon at the chevron's size whatever its
own default. The hint sits inside the link as `sr-only` text in brackets, so the accessible name reads
"Title (opens in GitHub, new tab)" in Chromium and in happy-dom alike (a leading comma came out as "Title , ..." in
Chromium, which the bracket form avoids). `target` and `rel` reach an app's `linkComponent`; the widened
`ListEntryLinkComponent` type keeps a component that declares only `href`, `className` and `children` assignable (the
existing test with such a component typechecks). `GitHubIcon` is the MIT Octicons mark in `currentColor`. Branch
coverage stays above the gate (91.81 %). No findings.
