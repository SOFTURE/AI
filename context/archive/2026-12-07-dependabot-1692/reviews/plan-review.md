# Plan review: dependabot-1692

Verdict: approved.

- Scope matches change.md: #1692's 28 updates, a lockfile rebuild, and the fixes the new versions need.
- Risk: `hyperframes` 0.9 to 0.10 and `satori` 0.63 to 0.64 are 0.x minors in marketing-kit; its render jobs and unit
  tests cover them, and the phase is done only when they pass. `ai` 7.1.0 is covered by the llm tests.
- The added lock entries are written by npm (no hand edits of entry content), so `npm ci` in CI sees the tree npm
  resolves.
