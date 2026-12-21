# Plan review: drafts-kind-tools

- Covers every point of #1861: tools as a set or a builder, maxSteps, first version and revisions, unchanged kinds
  without tools, the llm range.
- The options schema must keep refusing unknown keys (strictObject), so the new keys go into `kindSchema`.
- `maxSteps` without tools is harmless (llm sends no tools); no extra rule needed.
Verdict: approve.
