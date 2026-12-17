---
change_id: mcp-access-server-info-facts
title: "mcp-access: get_server_info answers the app's own facts"
status: archived
roadmap_item: null
branch: claude/mcp-access-server-info-facts
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An adopting app wants `get_server_info` to answer, in the same call that names the build, facts only the app knows:
its data volume's free space and what its working folders and caches take. `serverInfoTool.facts` (optional) is read
on each call and its keys are added to the answer.

## Context
- `get_server_info` answers the build info, the served name and version, the optional changelog and, with
  `tools: true`, the served contract. There is no way to add an app's own fields; copying the tool into the app would
  be a local workaround of the package.

## Scope
- `src/server/server-info.ts` (`facts` option, `readFacts`), `tests/server-info-facts.test.ts`, README, CHANGELOG,
  patch release 0.7.13 (with the unreleased `listOAuthGrants({ now })` fix).
- Out of scope: what the facts are; the app decides.

## Decisions (auto)
- The facts are spread first, so the tool's own keys (`server`, `release`, `commit`, `builtAt`, `startedAt`,
  `changelog`, `tools`) win over a fact of the same name.
- A failing reader adds nothing and logs the error class only, as the changelog provider does: the build info, the
  tool's purpose, still answers.
- No change of the tool's input schema, so the measured tool list and its version stay the same.

## Notes
- research and frame skipped: one optional field on an existing option, beside the changelog provider it mirrors.

## Done
`serverInfoTool.facts` ships in 0.7.13. Tests: facts added and re-read on every call, an async reader, the tool's own
keys winning a clash, a failing reader answering the build info with one log line that carries no message, and no
facts without a reader.
