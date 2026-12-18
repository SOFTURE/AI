---
change_id: llm-tools-steps-1835
---

# Plan: llm-tools-steps-1835

## Approach
`BaseRequest` gains `tools?: ToolSet` and `maxSteps?: number` (whole number of 1 or more, default 1). `callModel`
passes `tools`, `stopWhen: isStepCount(maxSteps)` and, when `maxSteps > 1`, a `prepareStep` that sets
`toolChoice: "none"` on the last step, so the final step answers. It collects finished steps through `onStepEnd`.
After the call: the provider cost sums over the steps; a final step that still ended on `tool-calls` (`maxSteps: 1`
with a client tool, or a model that ignored `toolChoice`) is `llm.invalid_output` with the usage of the steps. A timeout
or provider failure after finished steps reports their usage instead of none. The span gets
`softure.llm.steps` and one event `gen_ai.tool.call` per tool call (`gen_ai.tool.name`, `gen_ai.tool.call.id`,
`softure.llm.step`, `softure.llm.tool.provider_executed`, `softure.llm.tool.outcome` `ok`/`error`), never inputs or
outputs.

## Phases
### Phase 1: fake tool calls and the step loop (TDD)
- Tests first (`tests/tools.test.ts`): structured answer after two tool steps (tool executed with its input, usage
  and provider cost summed, one record); `maxSteps` reached: last step sent with `toolChoice: none`; tool call left
  on the final step → `llm.invalid_output` with usage; text answer after a tool step; a throwing tool is fed back and
  the call still answers; timeout after a tool step → `llm.timeout` with the finished step's usage; span events per
  tool call without input; `maxSteps` 0 / 1.5 → `RangeError`; default calls send no tools (unchanged).
- `fakeModel` `tool-call` response; `create-llm.ts` changes; shared `sumUsage` / `sumProviderCost` in `usage.ts`.
- Done when: `npx vitest run foundation/llm` passes.

### Phase 2: docs and release
- README (fields, a research example, tracing, testing table, limitations), CHANGELOG 0.4.2, version bump.
- Gates: typecheck, lint, tests, build.

## Decisions (auto)
- `maxSteps` instead of exposing `stopWhen`: a limit is what the issue asks for, and owning it lets the module force
  the final step to answer (`toolChoice: "none"`), so a structured call never ends on a tool call by running out of
  steps. A custom stop condition stays available through `streamChat`.
- With `maxSteps: 1` tools are sent as given (`toolChoice` auto): a provider-defined search runs inside the one step;
  a client tool call there ends as `llm.invalid_output`.
- No new error code: an answer without output is `llm.invalid_output`, as the contract already defines it; adding a
  code would break apps that switch over the codes exhaustively.
- Timeout and failure after finished steps record those steps' usage (as `streamChat` already does), so tokens spent
  on research are not lost from the records.
- A last step that calls a tool despite `toolChoice: "none"` makes the AI SDK throw `ToolChoiceViolationError`; it is
  mapped to `llm.invalid_output` (the model answered, not with the output), not to `llm.unavailable`.
- Version 0.4.2, not 0.5.0: the change is additive, and 0.5.0 would fall outside `^0.4.0` in `@softure-ai/drafts`
  (the same choice as mailing 0.3.1).

## Progress
- [x] Phase 1: fake tool calls and the step loop (TDD) (`tests/tools.test.ts` 14 passed: structured answer after two
  tool steps with usage 30/15 and provider cost 0.006 in one record; tool result in the next prompt; `toolChoice`
  auto then none; last step calling a tool → `llm.invalid_output` (the SDK's `ToolChoiceViolationError`, mapped) with
  the finished step's usage; default one step with tools; throwing tool fed back; timeout and 503 after a step record
  the step's usage; `maxSteps` 0 / 1.5 refused; no tools sent without tools; text after a tool step; span events
  without input or result; `npx vitest run foundation/llm` 119 passed, existing tests unchanged)
- [x] Phase 2: docs and release (README "Tools", fields, error table, tracing, testing; CHANGELOG 0.4.2; version and
  lockfile; typecheck, ESLint, language gate, build of core and llm green; `npx vitest run foundation/llm
  modules/drafts tests/repo` green except `deploy-workflows`, which needs `ssh-keygen` absent from the container and is
  not reached by this change)
