# Research: security-hono-4-13-28

## Findings
- The root `package-lock.json` holds one `node_modules/hono` entry, 4.13.18. Its requirers are `hyperframes` 0.10.46
  (`^4.13.16`, a dependency of `tools/marketing-kit`) and `@hono/node-server` (peer `^4 || ^5.0.0-0`). The advisory
  covers `< 4.13.26`.
- Both ranges already admit the fixed versions, so no override is needed: a lockfile refresh inside the ranges closes
  the alert. The newest 4.x release is 4.13.28 (engines `node >= 16.9.0`, unchanged).
- No source file in `modules/` or `tools/` imports `hono`; it is used only inside the `hyperframes` render CLI, which
  the marketing-kit tests exercise.
- No published package's `dependencies` or `peerDependencies` names `hono`, so adopting apps resolve it themselves and
  nothing needs a release.
