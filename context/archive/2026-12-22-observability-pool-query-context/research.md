---
change_id: observability-pool-query-context
---

# Research: observability-pool-query-context

Sources: `node_modules/@opentelemetry/instrumentation-pg/dist/instrumentation.cjs` (0.80.0, `_getPoolConnectPatch`,
`init`), `node_modules/pg-pool/index.js` (`connect`, `query`), `foundation/observability/src/node/pg-queries.ts`.

- `init()` registers the `pg-pool` module definition; its patch calls `this._wrap(prototype, "connect",
  this._getPoolConnectPatch())` each time it runs (on require and on `enable()` of an already loaded module), so an
  instance-level replacement of `_getPoolConnectPatch` is picked up by every later patch.
- With `ignoreConnectSpans` the patch returns `originalConnect.call(this, callback)` before the
  `context.bind(context.active(), callback)` it does when connect spans are on.
- `Pool.query()` calls `this.connect(callback)`. With no idle client and the pool full, the callback waits in
  `_pendingQueue` and runs from `_pulseQueue` after another caller's `release()`, in that caller's async context.
  The client's patched `query` then reads the active span from that context.
- The promise form of `pool.connect()` resumes in the awaiting caller's context and is not affected.
- `_getPoolConnectPatch` is private in the TypeScript declarations; it is reached through a narrow structural cast.
  A rename upstream makes the new test fail rather than silently pass.
