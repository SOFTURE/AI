# Research: mcp-access-compact-server-info

## Findings
- `src/server/server-info.ts` `registerServerInfoTool`: `tools !== true` registers an empty input; `tools: true`
  registers `{ name?: string }` and answers `describeToolContract(served, name, messages)`: every tool's `name`,
  `description`, `inputSchema`, or the named one, or `tools: []` with `toolNames` and `unknownToolHint`.
- `createMcpServerFactory` passes `serverInfoTool` through and measures the tool list with this tool in it, so a new
  description or input schema changes the version once (the recording server registers the same schema).
- Texts: `en.serverInfoTool` (`description`, `descriptionWithTools`, `nameInputDescription`, `toolsHint`,
  `unknownToolHint`), read through `getMcpAccessMessages(config)`; `McpAccessMessages = typeof en`, so new keys are
  overridable per locale at once.
- Tests: `tests/server-info-tool-contract-1078.test.ts` (contract over HTTP with `createMcpHandler`),
  `tests/server-info-messages-1117.test.ts` (locale and overrides).
- Size: in the issue's app the schemas are 90 % of the answer; names and descriptions alone are about 34 KB.

## Options
- A: a third value of `tools`, `"compact"`, with `names` only in that mode. Chosen: `true` stays byte for byte.
- B: `names` in both modes. Rejected: changes the `tools: true` input schema, so every app's version moves.
- C: paging the full answer. Out of scope in the issue.
