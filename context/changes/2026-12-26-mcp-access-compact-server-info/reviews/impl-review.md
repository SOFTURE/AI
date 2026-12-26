# Implementation review: mcp-access-compact-server-info

Verdict: approve.

- #2101 point 1: `tools: "compact"` with no input answers each served tool's `name` and `description` only; no
  `inputSchema` anywhere in the answer, which is shorter than the `tools: true` one (test "answers far less").
- Point 2: `names` (1 to 20, zod bound, refused above) together with `name`, answered in served order and each once;
  unknown names in `unknownNames` with `toolNames`, the known ones still answered (D5).
- Point 3: `toolsForm` (`"compact"` / `"full"`) and `compactToolsHint` in the answer itself.
- Point 4: the four new texts live in `en.serverInfoTool`, follow the config's overrides, and `description` in the
  options wins (test with an app config). The new description and input change the version once, only for apps that
  opt in.
- Point 5: README section "A compact contract", CHANGELOG `## Unreleased` with a Migrate line.
- `tools: true` unchanged: same input (`name` only), description, and no `toolsForm` (test). The #1078 and #1117 tests
  pass untouched.
- Residual risk: an empty `names` array is refused by the input schema (`min(1)`); a model omits the field instead.
- Gates: typecheck, ESLint, language gate, mcp-access and repository tests, full build green. Release: D6.
