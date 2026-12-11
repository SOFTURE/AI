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
- [x] 1 Client entry, test-first (de5abf3; csp-client.test.ts 4 tests red before the module existed, green after; a
  control test confirmed zod calls `Function` on the first parse without `jitless`)
- [x] 2 Docs and exports (84fec53; `./csp-client` export, README step and table row, CHANGELOG under Unreleased)
- [x] 3 Browser evidence: Chromium 158 headless, page served with `script-src 'self'`, esbuild bundle of zod plus a
  parse: without `CspCompat` the page reports `eval script-src`; with it, none (a deliberate inline script in both
  pages reports `inline script-src-elem`, proving the listener works)
- Gates: typecheck, ESLint, language gate, `npm run build` green; security suite and tests/repo 1823 passed
  (deploy-workflows needed `ssh-keygen` in the container, installed)

## Decisions (auto)
- Option 2 (component + README), not a report filter: a filter cannot tell the probe from a real `eval`.
- Released right away as a patch, 0.2.17 (security fix; dependents pin `^0.2.x`), bumped in this pull request.
- Separate entry `./csp-client` rather than adding to `./csp`: `./csp` runs in the proxy (no `"use client"`).
