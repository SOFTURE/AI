---
change_id: loading-counters-take-a-nonce
title: "ui, theme-notion: the loading state's counter scripts take a CSP nonce"
status: archived
roadmap_item: null
branch: claude/streamed-script-nonce
created: 2026-12-11
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
An app that enforces the nonce policy from `@softure-ai/security/csp` keeps its loading state's counters running:
`RouteLoading`, `LaunchScreen` and `TopLoadingBar` (in `@softure-ai/ui` and `@softure-ai/theme-notion`) take `nonce`
and stamp their inline script with it.

## Context
- The counters are `buildLaunchProgressScript()` text from `@softure-ai/pwa`, streamed inline by `StreamedScript`.
  Without a nonce or a hash the policy blocks them. A hash does not work across bundles: the script is the source of a
  function, which each bundle minifies under different names.
- Found while an adopting app moved its panel to the enforced nonce policy (its production-build e2e listed four
  inline counter scripts without the nonce on every streamed page).

## Constraints
- Without `nonce` the markup is unchanged; hydration stays silent though the browser hides the parsed nonce.
- Releases: theme-notion 0.60.0, ui 0.3.12.

## Notes
- frame and research skipped: one missing prop, cause shown above.
- Archived 2026-12-28: `RouteLoading`, `LaunchScreen` and `TopLoadingBar` take `nonce` and stamp their inline script with it; the skills 0.56.0 doctor (`change-not-archived`) found the folder still in context/changes/, so it was archived with the skills bump (#2143).

## Done
- `nonce` prop on the loading counters of `@softure-ai/ui` and `@softure-ai/theme-notion` (`streamed-script.tsx`, `launch-screen.tsx`), released with them.

## Roadmap handoff
- **Status:** done
- **Done:** `RouteLoading`, `LaunchScreen` and `TopLoadingBar` take `nonce` and stamp their inline script with it
