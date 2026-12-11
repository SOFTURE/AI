# Plan: security-csp-zod-jitless

## Approach
New entry `@softure-ai/security/csp-client` (`"use client"`): at module evaluation in the browser
(`typeof window !== "undefined"`) it calls zod's `config({ jitless: true })`; it exports `CspCompat`, a component
that renders nothing, for the root layout to render so the module is loaded on every page. On the server it does
nothing, so server-side parsing keeps the JIT. README "Content-Security-Policy for a Next.js app" gets the step and
the manual alternative; the policy is unchanged.

## Phases
1. **Client entry, test-first.** `csp-client.test.ts`: importing with a `window` sets `jitless`; without a
   `window` it stays unset; `CspCompat()` renders null; a zod object parse after it does not call `Function`.
2. **Docs and exports.** `package.json` export `./csp-client`, README step, CHANGELOG under `## Unreleased`.
3. **Browser evidence.** Chromium page with `script-src 'self'` and a bundle of zod + the entry: no
   `securitypolicyviolation`; the same bundle without the entry reports `eval`.

## Done when
- New tests pass; security suite, typecheck, ESLint, language gate and build green; browser check as in phase 3;
  CI on the pull request green.

## Progress

## Decisions (auto)
- Option 2 (component + README), not a report filter: a filter cannot tell the probe from a real `eval`.
- Separate entry `./csp-client` rather than adding to `./csp`: `./csp` runs in the proxy (no `"use client"`).
