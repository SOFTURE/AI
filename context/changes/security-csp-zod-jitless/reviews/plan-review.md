# Plan review: security-csp-zod-jitless

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | An app on a different zod copy would not see the package's `config` call. | Accepted as safe: zod keeps the config on `globalThis.__zod_globalConfig`, shared by every copy; the test reads that object. |
| 2 | Warning | `"sideEffects": false` lets a bundler drop a side-effect-only import. | Accepted: the layout renders `CspCompat`, so the module is used and its top-level code kept. |
| 3 | Suggestion | Setting `jitless` on the server would slow server-side parsing for no gain. | Accepted: the call is guarded by `typeof window !== "undefined"`. |
| 4 | Suggestion | A form that parses before hydration would still probe. | Documented: client modules of the root layout evaluate before any page component renders; README names the manual `config` call for other setups. |
