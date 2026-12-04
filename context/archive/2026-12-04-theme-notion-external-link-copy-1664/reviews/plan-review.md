# Plan review: theme-notion-external-link-copy-1664

Verdict: approve. Putting only the hint span on the client is the narrowest way to read a context without turning
`ExternalTextLink` and `ListEntry` into client components, which would break `linkComponent` and slots passed from a
Server Component. The client module exports only components, which the repository's client-module test demands.
`describeExternalLink` keeps its signature with an optional second argument, so existing callers are unaffected. A
per-link `hint` must still win over the provider. Watch: the gallery baseline moves with `text-inherit`; regenerate
it with the pinned Chromium and check it in CI.
