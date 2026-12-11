# Implementation review: security-csp-zod-jitless

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | With `"sideEffects": false`, a bundle that imports the entry without using `CspCompat` drops the module (seen in the esbuild check). | Accepted: the README tells the layout to render `<CspCompat />`; the browser check renders it and shows no violation. |
| 2 | Suggestion | The `Function` test depends on zod's cached probe not having run earlier in the worker. | Accepted: Vitest isolates each file, and the control run showed the probe fires without `jitless`. |
| 3 | Suggestion | The module imports `zod`; an app on zod 3 would pull zod 4 into the client bundle. | Accepted: the package already depends on zod 4, and the probe exists only in zod 4. |

Matches the plan; no scope beyond `change.md`.
