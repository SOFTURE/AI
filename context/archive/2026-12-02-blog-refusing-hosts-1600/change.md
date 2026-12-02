---
change_id: blog-refusing-hosts-1600
title: "blog: hosts that refuse automated link checks get a warning, not a dead-link error (issue #1600)"
status: archived
roadmap_item: null
issue: 1600
branch: claude/blog-refusing-hosts-1600
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent

Close [issue #1600](https://github.com/SOFTURE/AI/issues/1600): an adopting app's weekly `check --external` is red
because one live public page answers HTTP 403 to the checker on the CI runner. The app can name such hosts, and their
refusal (401, 403, 429) becomes the warning `external-link-refused`, so the weekly run turns red only on links that
are really gone.

## Context

`modules/blog/src/quality/external-links.ts` (the check), `check-files.ts` (where its findings join the rest),
`options.ts` (the `quality` options), `catalog.ts` (the rule list behind the skill's rules reference).

## Constraints

- Opt-in per host; hosts not listed behave exactly as today.
- From a listed host only 401, 403 and 429 are downgraded; 404, 410, 5xx and network failures stay errors.
- External findings honour the app's `quality.severity` overrides like every other rule.

## Notes

- Research and framing: skipped. The issue holds the measurement (the page answers 200 to an ordinary fetch, 403 to
  the runner) and the code paths are three short files read in full while filing it.
- Archived 2026-12-02: the option, the rule, the override wiring, tests, README and CHANGELOG under Unreleased.

## Done
`quality.externalLinks.refusingHosts` turns a 401, 403 or 429 from a listed host into the warning
`external-link-refused`; everything else stays `external-link-dead`. External findings follow `severity` overrides.
Ships in `@softure-ai/blog` 0.5.5.
