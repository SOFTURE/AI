---
change_id: blog-refusing-hosts-1600
verdict: approved
---

# Plan review

- Scope matches change.md: opt-in, only refusal statuses downgraded. No finding.
- Contract: `checkExternalLinks` stays source-compatible (third argument optional). No finding.
- Tests cover the listed host, a subdomain, a non-refusal status and an unlisted host, plus the severity override. No finding.
- Verdict: approved, no changes.
