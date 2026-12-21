# Implementation review: drafts-kind-tools

- Matches the plan: `tools` (set or builder) and `maxSteps` reach `generateText` and `generateStructured` for the
  first version and revisions; a kind without them sends no `tools` or `maxSteps` key (test reads the model call).
- The builder runs once per model request with the same input as `buildPrompt`; it is called before the model, so a
  throwing builder propagates like a throwing `buildPrompt`.
- Options keep refusing unknown keys; bad tools and `maxSteps` below 1 are refused at config load.
Verdict: approve.
