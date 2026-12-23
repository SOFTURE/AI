---
change_id: mcp-access-untrusted-loose-markers
title: "mcp-access: the untrusted wrapper defuses every variant of its markers, not only exact copies"
status: archived
roadmap_item: null
issue: 1967
branch: claude/project-thread-thtizu
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
Text wrapped by `createUntrustedWrapper` cannot close the data block early with any variant of the marker a model
would still read as the marker. Today only exact copies (any case) are defused.

## Context
- `modules/mcp-access/src/server/untrusted.ts` escapes the marker and matches it literally, case-insensitive.
- Issue #1967 lists variants that pass: other spacing and line breaks, invisible characters inside a word, full-width
  brackets and letters, look-alike brackets, a backslash for the slash. An adopting app carries its own loose matcher.

## Scope
- A loose pattern derived from each marker; every match defused by turning its brackets round.
- Tests per variant, ordinary text and a `[[...]]` link unchanged, idempotence, a long-input timing case.
- README and an `## Unreleased` CHANGELOG entry. No version bump: the coordinator releases the batch.

## Decisions (auto)
- Defuse by replacing look-alike brackets with round ones (as the issue suggests) instead of a zero-width joiner: a
  joiner is invisible, so the defused text still reads as the marker. A marker without brackets keeps the joiner.
- The whole marker must match (loosely), so `[[Note content]]` and `[NOTE]` stay unchanged.
- Every gap quantifier is bounded ({0,16}) so the pattern stays linear on hostile input.
- No version bump in this change: #1966 and #1970 change the same package in parallel and the coordinator releases
  them together.

## Notes
- frame skipped: the issue names the defect, the variants and the fix.
