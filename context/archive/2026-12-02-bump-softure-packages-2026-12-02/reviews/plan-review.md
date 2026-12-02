# Plan review: bump-softure-packages-2026-12-02

Verdict: approved. Two transitive security bumps within their declared ranges plus an override floor; no project
code changes, so no new test is needed. The gates cover the tools that load `minimatch` (ESLint, Vitest) and `ws`.
