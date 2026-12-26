# Plan: mcp-access-compact-server-info

## Approach
`ServerInfoToolOptions.tools` becomes `boolean | "compact"`. With `"compact"` the tool's input is
`{ name?: string, names?: string[] (1..20) }` and its description `descriptionCompact`. The answer:
- no `name`/`names`: `toolsForm: "compact"`, `tools: [{ name, description }]`, `toolsHint: compactToolsHint`
  (the list has no input schemas on purpose; pass `name` or `names` for a tool's full current contract);
- with `name` and/or `names` (union, served order): `toolsForm: "full"`, those tools' full contract, `toolsHint`;
  any unknown name adds `toolNames` (every served name) and `unknownNames`, hint `unknownToolHint` when none matched,
  `unknownNamesHint` when some did.
`tools: true` and off are unchanged. README section, CHANGELOG `## Unreleased`.

## Decisions (auto)
- D1 Value `"compact"` of `tools` (the issue's own example name).
- D2 `names` only with `"compact"`: `tools: true` keeps its input schema, so its version does not move.
- D3 `names` bounded to 20 entries (zod `max(20)`); more answers the SDK's input error. Enough for a few calls ahead;
  the full contract stays one option away (`tools: true`).
- D4 `toolsForm` only in compact mode answers, so a `tools: true` answer stays as it is.
- D5 A partial match answers the known tools and `unknownNames` + `toolNames`, instead of failing the whole call.
- D6 No version bump here: #2102 also changes mcp-access; whichever merges last bumps (patch, agent-ready `^0.7.0`).

## Phase 1 (red tests first)
- `tests/server-info-compact-2101.test.ts`: compact list without schemas and with the hint and `toolsForm`; `name`
  and `names` answer full contracts in served order without duplicates; partial and full unknown names; the input
  schema (both optional, `names` max 20, strict input) and description; `tools: true` input and answer unchanged;
  a compact answer is smaller than the full one; locale override of the new texts.
- Implement in `src/server/server-info.ts` and `src/messages/en.ts`; README; CHANGELOG.
- Done when: mcp-access tests, typecheck, lint (with the language gate), mcp-access build green.

## Risks and rollback
- An app that sets `tools: "compact"` gets a new tool description and input, so its version changes once (intended).
  Rollback: revert the PR.

## Progress
- [x] Phase 1 (d9d85d3): red first (7 of 10 new tests failed: no compact form, no `names`, no new texts), then green.
  mcp-access + repository tests 1,702 passed (the one failure, `tests/repo/deploy-workflows.test.ts`, was the
  container's missing `ssh-keygen`; 319 passed after installing openssh-client). Typecheck, ESLint on mcp-access and
  the language gate clean; `npm run build` green. No version bump (D6).
