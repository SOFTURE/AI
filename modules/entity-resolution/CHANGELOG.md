# Changelog

Newest first. Each version lists what changed for an app that uses the module. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.1.0

- First version (#1799): observations from many sources grouped into entities by normalised hard keys (domain, E.164
  phone, email, social handle, tax id, the app's own types), platform keys that never merge, a rule score (name,
  address, distance in metres, soft keys) with merge and review thresholds, an AI judge on `@softure-ai/llm` with a
  per-run limit, a ledger of every attach, merge, split and decision with `undoMerge`, rejected pairs remembered until
  `recheckPair`, `resplitEntity`, `runDedupe`, suspicious entities and an admin page (review queue, recent merges with
  undo, suspicious entities).
