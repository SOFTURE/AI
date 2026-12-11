---
change_id: security-csp-zod-jitless
title: "security/csp: stop zod's JIT probe from reporting a blocked eval (issue #1751)"
status: archived
roadmap_item: null
issue: 1751
branch: claude/project-thread-5pg95n
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent
An app that enforces the nonce policy from `@softure-ai/security/csp` gets no `script-src` `eval` violation from
zod's JIT feature probe: the package ships the fix and the README names it, so the report endpoint and an e2e that
fails on any violation stay clean.

## Context
- Issue #1751 (labels `pkg: security`). Zod 4 probes `Function("")` on the first object parse unless
  `globalConfig.jitless` is set; the caught throw is still reported as a violation under a `script-src` without
  `'unsafe-eval'`. Nothing breaks: zod falls back to its interpreter.
- Zod keeps its global config on `globalThis.__zod_globalConfig`, shared by every zod copy in the bundle.

## Constraints
- No `'unsafe-eval'` in production; the policy itself does not change.
- Without the new code nothing changes for an app; the server side keeps zod's JIT.
- Public text neutral (SOFTURE/AI is public).

## Notes
- frame skipped: the problem and its fix are stated with evidence in the issue.
- Archived 2026-12-11: `CspCompat` from the new `@softure-ai/security/csp-client` entry sets zod's `jitless` in the browser, so the nonce policy no longer reports zod's JIT probe as a blocked `eval`; released as 0.2.17.
