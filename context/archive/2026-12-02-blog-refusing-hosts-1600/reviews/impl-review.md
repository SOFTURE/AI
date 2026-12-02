---
change_id: blog-refusing-hosts-1600
verdict: approved
---

# Implementation review

- Drift from plan: none. Option, rule, catalog and skill reference entry, override wiring, README, CHANGELOG.
- Tests: `links.test.ts` (listed host 403, subdomain 429, listed 404, look-alike `notbank.example`, unlisted host,
  network failure) and `check-cli.test.ts` (config option end to end, `severity` override on an external finding)
  were red before the change and pass after it; `npx vitest run modules/blog`: 775 passed.
- Reuse: `check-files.ts` uses the existing `applySeverity` instead of a copy.
- Verdict: approved.
