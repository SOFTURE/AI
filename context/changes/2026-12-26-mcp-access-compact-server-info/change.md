---
change_id: mcp-access-compact-server-info
title: "mcp-access: get_server_info answers a compact contract, with the schemas of the named tools only (issue #2101)"
status: archived
roadmap_item: null
issue: 2101
branch: claude/project-thread-jz2l47
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
1. `serverInfoTool: { tools: "compact" }`: without a name, `get_server_info` lists each served tool's name and
   description, no input schema; with `name` or `names` it answers those tools' full contract.
2. `names` (a bounded array) reads several tools' contracts in one call; an unknown name answers `toolNames`.
3. The answer says its form (`toolsForm`) and how to get the schemas, in the hint.
4. Texts from the messages (`serverInfoTool`), `description` still wins; README says when to pick the compact form.
   Closes #2101.

## Context
- Issue #2101 (`enhancement`, `pkg: mcp-access`), on mcp-access 0.7.15. Built on #1078 (`tools: true`) and #1117
  (texts from the messages).
- Measured in an adopting app: 71 tools, about 270 KB per call, 244 KB of it input schemas.

## Constraints
- `tools: true` keeps today's input schema, description and answer, so an app that does not opt in sees no change
  and no version change.
- Patch release: agent-ready allows mcp-access `^0.7.0`.

## Notes
- `frame` skipped: the issue states the problem, the measurement and the proposal.
