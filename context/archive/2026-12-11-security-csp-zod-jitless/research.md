# Research: security-csp-zod-jitless

## Findings
- `zod/v4/core/util.js` `allowsEval` is a cached lazy probe: it returns `false` without calling `Function` when
  `globalConfig.jitless` is set (zod 4.6.7, the version `@softure-ai/security` depends on).
- `zod/v4/core/core.js`: `globalConfig` is `globalThis.__zod_globalConfig`, created on first load; `config(patch)`
  assigns into it. Every zod copy in a page reads the same object, so setting it once covers the app's zod too.
- The probe runs on the first object parse, not on module load, so a module evaluated by the root layout before
  any form parses is early enough.
- `@softure-ai/security` declares `"sideEffects": false`: a bare side-effect import would be dropped by the bundler,
  so the fix must be an export the layout uses (a component), with the setting done at module evaluation.
- Client modules in other packages (`analytics/src/next/channel-keeper-client.tsx`, `auth/src/ui/*`) start with
  `"use client"`; tsc keeps the directive in `dist`.
- Filtering the report in `createCspReportHandler` cannot tell the probe from a real `eval` (the source is a hashed
  chunk), and the browser still logs it; rejected.

## Options
1. README note only: every app copies the snippet. 2. A client component exported by the package plus the README
   note. 3. Report filter (rejected above).

Recommendation: option 2.
