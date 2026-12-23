---
change_id: llm-schema-mismatch-billed-cost
title: "llm: keep the provider's billed cost when generateStructured fails on the schema (issue #2003)"
status: archived
roadmap_item: null
issue: 2003
branch: claude/project-thread-9pw51d
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
When `generateStructured` ends with `llm.invalid_output` (the answer does not match the schema) or with
`llm.output_truncated` raised as `NoObjectGeneratedError`, `onUsage` and `onCall` carry the cost the provider billed
for that answer, so an app that settles a budget reservation with the billed cost does not have to estimate it.

## Context
- Issue #2003 (author MEMBER). `classifyFailure` builds the outcome from `NoObjectGeneratedError`, which carries usage
  but no provider metadata; `withFinishedSteps` returns early because the outcome already has usage.
- The finished steps collected through `onStepEnd` (#1835) carry the provider metadata.

## Scope
- `withFinishedSteps`: a failed outcome that has usage but no provider cost takes the summed provider cost of the
  finished steps.
- Tests for both codes, CHANGELOG under `## Unreleased`. No version bump in this change: the release follows the
  coordinator's rules (shared with #2002).

## Decisions (auto)
- Keep the error's own usage and model (the outcome's), add only `providerCostUsd`: the error's usage is the SDK's
  total, the same figure the steps add up to.

## Notes
- frame skipped: the issue names the cause and the fix.
