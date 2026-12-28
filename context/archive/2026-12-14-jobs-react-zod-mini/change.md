---
change_id: jobs-react-zod-mini
title: "jobs, mcp-access: client components carry no full zod"
status: archived
roadmap_item: null
branch: claude/jobs-react-zod-mini
created: 2026-12-14
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
A client component that uses `useJobStatus` or `useJobsChange` (`@softure-ai/jobs/react`) no longer pulls the whole
of zod into the browser. The hooks check the status and change routes' answers with `zod/mini` schemas of their own,
with the same rules as the server's. The token manager of `@softure-ai/mcp-access` reads its name limit from a file
without imports instead of `options.ts` and its zod schemas. A test over a browser bundle of each holds it.

## Context
- Found while an adopting app measured its panel's client scripts (production build, gzip): full zod (99 KB raw,
  27 KB gzip in that app's chunks) sat on seven screens only because of these two hooks.
- `import { z } from "zod"` keeps zod's classic API whole, its locales included; an esbuild browser bundle of the hooks
  measured 94.7 KB gzip. With `import * as z from "zod/mini"` and the progress schema copied out of `progress.ts`
  (which the server side keeps on full zod) it measures 8.6 KB.

## Scope
- jobs: `src/react/job-status-schema.ts` (new), both hooks, `tests/react-bundle.test.ts` (new), CHANGELOG, 0.1.21.
- mcp-access: `src/limits.ts` (new, re-exported from `options.ts`), the token manager's import,
  `tests/token-manager-bundle.test.ts` (new), CHANGELOG, 0.7.12.
- Out of scope: the server side (`progress.ts`, `summary.ts`, `options.ts`, `/next`) keeps full zod; no export changes.

## Decisions (auto)
- A browser copy of `jobProgressSchema` instead of moving `progress.ts` to zod/mini: its export is public API typed as
  a classic zod schema. The test parses one list of samples with both and requires the same verdicts.
- The budget is 12 KB gzip, the measured 8.6 KB plus room for one more check.

## Notes
- research and frame skipped: the cause is measured above and the fix is local to two files.
- Archived 2026-12-28: the jobs hooks and the mcp-access token manager check answers with zod/mini (jobs 0.1.21, mcp-access 0.7.12); the skills 0.56.0 doctor (`change-not-archived`) found the folder still in context/changes/, so it was archived with the skills bump (#2143).

## Done
- `src/react/job-status-schema.ts` and `tests/react-bundle.test.ts` in jobs, `src/limits.ts` and `tests/token-manager-bundle.test.ts` in mcp-access; released in jobs 0.1.21 and mcp-access 0.7.12.

## Roadmap handoff
- **Status:** done
- **Done:** the jobs hooks and the mcp-access token manager check answers with zod/mini (jobs 0.1.21, mcp-access 0.7.12)
