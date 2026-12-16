---
change_id: entity-resolution-package
title: "New package @softure-ai/entity-resolution: observations to entities with reversible merges and an AI judge (issue #1799)"
status: archived
roadmap_item: null
issue: 1799
branch: claude/project-thread-lzso6y
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent
An adopting app turns observations from many sources (a maps listing, a website, a booking portal, social profiles)
into one record per real business. `@softure-ai/entity-resolution` stores observations as they came, groups them into
entities by normalised keys, rule scores and an AI judge, and keeps every attach, merge, split and decision in a
ledger, so each merge is explained and can be undone. The owner approved the new package (issue #1799).

## Context
- Shared packages first: the owner asked for every shared package to be built in this repository before the app that
  needs them starts.
- The judge calls a model through `@softure-ai/llm` (`generateStructured`); its tests use `@softure-ai/llm/testing`.
- Postgres schema per module, plain SQL migrations, PGlite in unit tests (docs/02-module-standard.md §4, §10).

## Constraints
- No real provider call in tests; the judge is tested with the fake model.
- Every merge is reversible from the ledger; a rejected pair is never proposed again unless re-checked.
- Code and docs in English; admin copy in `src/messages/en.ts`.

## Notes
- frame skipped: the issue states the problem, the shape and the acceptance tests.

## Done
- `modules/entity-resolution` 0.1.0: key normalisers and the rule score (`.`), matching, decisions, reads and the LLM
  judge (`/server`), the admin page and its actions (`/next`), the lists (`/ui`), migration
  `0001_create_entity_resolution.sql` (schema `entity_resolution`), README with the twelve sections.
- Root README lists the module; `tests/repo/release-tags.test.ts` counts 39 public packages.
- Release: the first publish of a new package needs `NPM_TOKEN` (scripts/release/README.md, "First release of a new
  package").
