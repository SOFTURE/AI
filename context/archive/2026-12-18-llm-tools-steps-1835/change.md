---
change_id: llm-tools-steps-1835
title: "llm: tools and a step limit in generateText and generateStructured (issue #1835)"
status: archived
roadmap_item: null
issue: 1835
branch: claude/project-thread-a4guo6
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An adopting app writes a first message to a business after a short research step: the model may call a web search
and a page fetch a few times, then answers a zod schema. Today `generateStructured` and `generateText` take no tools,
so the app drops to the AI SDK and loses the module's time limit, retries, usage and cost records and spans. Issue
#1835.

## Scope
- `generateStructured` and `generateText` accept `tools` (an AI SDK `ToolSet`, provider-defined tools included) and
  `maxSteps` (default 1, today's behaviour). The structured output or the text is read from the final step.
- The time limit covers every step; usage and provider cost sum over the steps; one span per call with an event per
  tool call; `softure.llm.steps` on the span.
- `fakeModel` scripts tool calls (`{ kind: "tool-call", toolName, input }`).
- README, CHANGELOG, version 0.4.2.
- Out of scope: passing tools through `@softure-ai/drafts` (a follow-up once this version is published).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue states the gap, the consumer and the acceptance.

## Done
`@softure-ai/llm` 0.4.2: `generateStructured` and `generateText` take `tools` and `maxSteps` (default 1). The model
researches for up to `maxSteps - 1` steps and answers in the last one (`toolChoice: "none"`); one time limit, one
usage record with the usage and billed cost of every step, one span with a `gen_ai.tool.call` event per tool call;
`fakeModel` scripts tool calls. Passing tools through `@softure-ai/drafts` is a follow-up once 0.4.2 is published.
