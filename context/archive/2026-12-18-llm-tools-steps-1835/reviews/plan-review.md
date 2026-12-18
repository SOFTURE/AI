---
change_id: llm-tools-steps-1835
verdict: approved
---

# Plan review: llm-tools-steps-1835

- Covers #1835's acceptance: a structured answer after up to N tool steps, tested on the fake model; existing calls
  unchanged (default `maxSteps` 1, no tools sent unless given; existing tests stay green).
- Time limit over every step: already true of the single abort signal; the timeout-after-a-step test proves it.
- Privacy: span events carry tool names and ids only, never inputs or results; attributes still never on spans.
- Risk: `toolChoice: "none"` with `maxSteps > 1` also forbids provider-defined tools on the last step. Documented;
  acceptable, the earlier steps had them.
- Risk: a step limit reached on a client tool call with `maxSteps: 1` silently looking like bad output. Documented in
  README with the advice to set `maxSteps` above 1 for client tools.
- Verdict: approved.
