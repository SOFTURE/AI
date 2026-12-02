---
change_id: observability-rule-receiver-1599
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (0c0d28e).

- Acceptance of #1599: the adopting app's three routes (mail, mail without RESOLVED, no integration) become three
  contact point names on the rules; `apply` keeps them and checks they exist, so its `receivers.json` workaround can
  go. Policies are not touched, as the issue requires.
- Safety: every named contact point is checked before any write, so a typo never reaches Grafana half applied; the
  dry run reports the same refusal.
- Compatibility: files without rule receivers produce the same lookups, body and steps; the schema only loosens
  (a key once refused is now accepted), so no valid file becomes invalid.
- The extra lookups are one `GET` per distinct name, a handful at most.

Verdict: approved, no changes.
