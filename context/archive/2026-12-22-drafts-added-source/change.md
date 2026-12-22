---
change_id: drafts-added-source
title: "drafts: a draft the app wrote itself is no longer labelled as written by AI"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-0do8ii
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`addDraft` stores a draft the app wrote itself (a template, its own text), but its first version is stored with the
source `generated`, which the README defines as the first AI answer and the UI shows as "written by AI". A reviewer
deciding whether to approve a message must see where its text came from, so an app-written first version needs its
own source.

## Context
- `insertDraft` (`src/server/drafts.ts`) hard-codes `source = "generated"` for both `createDraft` and `addDraft`.
- The source list lives in `DRAFT_VERSION_SOURCES` (`src/contract.ts`), the Drizzle enum (`src/schema.ts`), the
  CHECK in `migrations/0001_create_drafts.sql` and the copy (`src/messages/en.ts`, `source.*`).
- A model-written version always has a model (non-empty, checked in the database); an app-written one never does.

## Scope
- New source `added`: contract, schema, copy, README.
- `insertDraft` takes the source from its caller: `createDraft` passes `generated`, `addDraft` passes `added`.
- Migration 0002 replaces the CHECK on `versions.source` and relabels existing first versions that have no model
  (written through `addDraft`) as `added`.
- Tests, CHANGELOG.
- Out of scope: the GDPR deletion path (its own change, `drafts-delete-subject`).

## Decisions (auto)
- Name `added`, matching `addDraft`: the copy says "written by the app".
- Backfill in the migration: a first version with source `generated` and no model can only come from `addDraft`, so
  the relabel is exact and the history of existing drafts tells the truth too.
- Release together with `drafts-delete-subject` as 0.3.0: a new union member is additive, nothing in the repository
  depends on the package, and 0.2.0 was never published.

## Notes
- research skipped: the defect is in one function and the source list, read in full; the migration pattern
  (dropping an unnamed CHECK by its generated name) follows `modules/mailing/migrations/0004`.
- frame skipped: a concrete defect in existing behaviour.
- The example app does not mount drafts, so `examples/next-app/e2e/migrations.spec.ts` does not list its migrations.
