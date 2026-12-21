# Research: drafts-kind-tools

- `createDraft` and `requestRevision` both build a `DraftPromptInput` (`kind`, `subjectId`, `context`) before calling
  `generateDraftText`; the tool builder can take the same input.
- `@softure-ai/llm` 0.4.2 is on npm (`npm view @softure-ai/llm version` = 0.4.2) and in this repository. Without
  `tools` it sends no tools; `maxSteps` must be a whole number of 1 or more, else the call throws.
- `fakeModel({ kind: "tool-call", toolName, input })` answers with a tool call; with `maxSteps` above 1 the next
  step takes the next response, and `doGenerateCalls[n].tools` shows what each call sent.
- Nothing in this repository depends on `@softure-ai/drafts` (only its own package.json names it).
