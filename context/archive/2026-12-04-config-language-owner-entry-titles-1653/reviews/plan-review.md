---
change_id: config-language-owner-entry-titles-1653
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (78d81fe).

- Acceptance of #1653: the red tests cover each owner section, a ticked entry with its suffix, the handoff line and
  `owner_queue[].text`; the negative cases keep the gate for the same lines elsewhere.
- Safety: the skip stays structural (section + item head), like #1590; non-owner sections and other JSON keys stay
  checked. The tab-indented list item that is no item head still closes the item, unchanged.
- Two existing tests pin the old behaviour and are rewritten to the new contract, which the issue asks for; this is a
  contract change, not a loosened test.

Verdict: approved, no changes.
