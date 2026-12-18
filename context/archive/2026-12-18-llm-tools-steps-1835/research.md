---
change_id: llm-tools-steps-1835
---

# Research: llm-tools-steps-1835

## What exists
- `foundation/llm/src/create-llm.ts`: both calls go through `runCall` → `callModel`, one AI SDK `generateText` under
  one `AbortController` timer (the time limit already spans the whole SDK call, every step included). Usage is read
  from `totalUsage` (summed over steps by the SDK); the provider cost only from `providerMetadata`, which is the last
  step's.
- `stream-chat.ts` already sums the provider cost over steps (`sumProviderCost`) and the usage of finished steps on an
  abort (`sumUsage`).
- `fakeModel` (doGenerate) answers text, output, truncated, unavailable, hang; no tool calls. `fakeChatModel`
  (doStream) has a `tool-call` response.

## AI SDK 7.1.4 behaviour (read in `node_modules/ai/dist/index.js`)
- `stopWhen` defaults to `isStepCount(1)`. Each step sends `responseFormat` of the `output` setting, the tools and the
  step's `toolChoice` (`prepareStep` can override `toolChoice` / `activeTools` per step).
- The output is parsed only when the last step ended `stop`, or with text and not `tool-calls`. When the step limit is
  reached on a tool call, no output exists and reading `result.output` throws `NoOutputGeneratedError`.
- A client tool whose `execute` throws becomes a `tool-error` content part; the loop goes on and the model sees it.
- Provider-defined tools (e.g. a provider's web search) run on the provider inside one step: the step ends `stop` with
  `tool-call` / `tool-result` parts marked `providerExecuted`.
- `onStepEnd` gets each finished step (`content`, `usage`, `providerMetadata`, `finishReason`).
- Some providers need the tool definitions while the history holds tool calls, so the last step keeps the tools and
  forbids calls with `toolChoice: "none"` rather than removing them.
