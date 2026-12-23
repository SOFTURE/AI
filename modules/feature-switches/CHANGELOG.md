# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/feature-switches`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`feature-switches@x.y.z`).

## Unreleased

- A rejected save (the network drops mid-submit, a stale action after a deploy) no longer crashes `SwitchPanel` to
  the error boundary: the switch shows the generic `core.unexpected` error, goes back to its old value and reports the
  cause with `console.error`. Needs `@softure-ai/ui` 0.3.14 (`useGuardedActionState`). Migrate: update
  `@softure-ai/ui` to `^0.3.14`.

## 0.2.2

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./next`, `./ui` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
  - Migrate: nothing.

## 0.2.1

- **Dependencies:** `zod` ^4.6.7 (was ^4.6.5), so a fresh install takes the fixed zod release.

## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `featureSwitches({ messages: { pl: myTranslation } })`; a key it leaves
  out reads English. Switch labels and descriptions take any locale key.
- README: `SwitchPanel` follows `UiLocaleProvider` when given no `locale`; server code takes it from `config`
  (#435).

## 0.1.8

- The `@softure-ai/ui` peer range also accepts 0.2.0.

## 0.1.7

- `toSwitchPanelRows(views, messages, config)` and `describeSwitchSource` from `/next`: the panel's row mapping, for an app that builds the panel inside its own page shell; `getSwitchContext` from `/next` and `getFeatureSwitchesRoutes` from `/server` too.
- `setSwitchAction` revalidates `routes.panel` after a stored change, so the row's source note is fresh without a reload. An app that mounts its own panel page names its path in `featureSwitches({ routes: { panel } })`.
- `exportSwitchesUserData` and `deleteSwitchesUserData` take `{ db }` only. **Changed:** `deleteSwitchesUserData` returns `ok({ clearedSwitches })` instead of `ok()`; the privacy contributor still answers `ok()`.
- README: adopting an existing switches table (a checklist the test suite runs with `baseline: { "feature-switches": 1 }`), changing a switch from SQL, and the Vitest `server.deps.inline` setting for tests that import `/next`.

## 0.1.6

- `override: "towards-fail-mode"` on a switch: its environment variable can move it only to the fail-mode value; the other value is ignored and logged once.
- Adapters use the configured database handle; `@softure-ai/ui` is a peer dependency.
