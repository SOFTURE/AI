---
change_id: config-language-owner-queue-pending-2027
---

# Research

## Facts

- `tools/config/src/language/owner-fields.ts`: `readOwnerFieldValues()` calls
  `collectOwnerFields(data.owner_queue, values)` for `context/state.json`; nothing reads `owner_queue_pending`.
- `@softure-ai/skills` `context_state.py` (`build_state`): an owner entry with `after` goes to `owner_queue_pending`,
  the rest to `owner_queue`; both carry the same entry shape (`text`, `title`, `why`, `steps`, `answers`, `refs`,
  `origin`). Its validator loops `for key in ("owner_queue", "owner_queue_pending")`.
- `tools/config/tests/pl/owner-fields.test.ts` covers `owner_queue[]` only.

## Options

1. Add `data.owner_queue_pending` next to `data.owner_queue`.
2. Read every top-level key whose name starts with `owner_queue` and holds an array: covers both, and a later queue
   (the issue asks for "any later queue") without another release of config.

Recommendation: option 2. The prefix is the naming `context_state.py` uses for its owner queues; other top-level keys
(`queued`, `roadmap`, `changes`) stay checked.
