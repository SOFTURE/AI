# Plan: loading-counters-take-a-nonce

## Approach
`StreamedScript` (both packages) renders `<script nonce={nonce} suppressHydrationWarning …>`; `LaunchScreen`,
`TopLoadingBar` and `RouteLoading` pass `nonce` through. README (theme-notion `RouteLoading`, ui props list),
CHANGELOGs, versions.

## Phases
1. **Prop, test-first.** theme-notion `tests/notion/RouteLoading.test.tsx`, ui `tests/app-components-960.test.tsx`:
   both counters carry the nonce, none without one, hydration with the nonce hidden logs nothing.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green.

## Progress
- [x] 1 Prop, test-first (5 new tests failed with the old components, 37 of 37 pass in the four touched files)

## Decisions (auto)
- A prop rather than reading the nonce inside the package: the components stay free of `next/headers`.
- `suppressHydrationWarning` on the script: a browser hides a parsed script's nonce attribute.
