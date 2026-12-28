# Plan: jobs-react-zod-mini

## Approach
- `src/react/job-status-schema.ts`: `import * as z from "zod/mini"`; `browserJobProgressSchema` (the rules of
  `jobProgressSchema`), `ownJobStatusSchema`, `errorBodySchema`, `jobsChangeSchema`.
- `use-job-status.ts` and `use-jobs-change.ts` import them; neither imports `zod` nor `../progress.js` any more.

## Phases
1. **Test first** (`tests/react-bundle.test.ts`): an esbuild browser bundle of `src/react/index.ts` (React external)
   carries zod's mini files, no `zod/v4/classic/` or `zod/v4/locales/` file, no server file of the module, under
   12 KB gzip; the browser and server progress schemas give the same verdicts on one sample list; the status and
   change schemas accept good answers and refuse malformed ones. Red before (bundle tests fail), green after.
2. **Schemas and hooks**, the existing hook tests unchanged and green.
3. CHANGELOG, 0.1.21.
4. **mcp-access, test first** (`tests/token-manager-bundle.test.ts`): the token manager's browser bundle carries no
   zod and no server file, under 6 KB gzip; then `src/limits.ts`, CHANGELOG, 0.7.12.

## Done when
- New tests red before, green after; the jobs suite, typecheck, ESLint, language gate, build and CI green; 0.1.21 and
  mcp-access 0.7.12 released.

## Progress
- [x] 1 Bundle and schema tests (7 tests; 4 bundle tests red on the old hooks)
- [x] 2 Schemas and hooks (bundle 94.7 KB → 8.6 KB gzip; hook tests 19 of 19 unchanged)
- [x] 3 CHANGELOG, 0.1.21
- [x] 4 mcp-access token manager (bundle 97.4 KB → 3.1 KB gzip; 3 of 4 new tests red before)
