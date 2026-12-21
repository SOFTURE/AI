---
change_id: drafts-kind-tools
title: "drafts: a draft kind passes its tools and maxSteps to the model"
status: archived
archived_at: 2026-12-21
roadmap_item: null
issue: 1861
branch: claude/project-thread-921caq
created: 2026-12-21
updated: 2026-12-21
---

## Intent
`@softure-ai/llm` 0.4.2 (#1835) takes `tools` and `maxSteps` on `generateText` and `generateStructured`, but a
`DraftKind` cannot declare them and `generateDraftText` sends only `system`, `prompt`, `maxOutputTokens` and
`attributes`. An adopting app that researches the recipient (fetch a website, search the web) before writing an
outreach draft has to run that research outside the module and squeeze it into the prompt context. A kind gets
optional `tools` (a `ToolSet`, or a builder from the prompt input) and `maxSteps`, passed to the model for the first
version and for revisions.

## Context
- `modules/drafts/src/options.ts`: `DraftKind`, `kindSchema`.
- `modules/drafts/src/server/generate.ts`: `generateDraftText`; callers in `server/drafts.ts` (`createDraft`,
  `requestRevision`).
- `foundation/llm/src/create-llm.ts`: `BaseRequest.tools`, `maxSteps` (0.4.2, published).
- `foundation/llm/src/testing/index.ts`: `fakeModel` `tool-call` responses.

## Constraints
- A kind without tools sends exactly what it sends today (no `tools` or `maxSteps` key).
- `@softure-ai/llm` peer and dev range move to `^0.4.2`.
- Released as drafts 0.2.0: nothing in this repository depends on drafts, and a 0.x minor may narrow a peer range.

## Notes
- Research skipped: the issue names the code paths and the llm API is already in this repository; the facts are in
  `research.md` in short form.

## Decisions (auto)
- The tools type is `NonNullable<TextRequest["tools"]>` from `@softure-ai/llm`, exported as `DraftTools`, so drafts
  needs no runtime import of `ai`.
- The tool builder gets the same `DraftPromptInput` as `buildPrompt`, for the first version and for revisions.
- `maxSteps` is passed as given; no default above 1 when tools are set (the llm default stays the single source).
- `generateDraftText` takes an options object (kind, prompt, input, attributes) now that it needs four inputs.
- The version bump (0.2.0) rides the same pull request, as for other single-package changes.
