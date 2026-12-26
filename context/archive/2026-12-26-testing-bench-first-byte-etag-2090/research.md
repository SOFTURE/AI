---
change_id: testing-bench-first-byte-etag-2090
status: archived
---

# Research: first byte, conditional requests, named causes, prepare on requests

## What exists (testing 0.12.0)

- `startBenchServer().request(path, init)` times `fetch` until the whole body is read and answers
  `{ ms, status, bytes, statements, body? }`; the response's headers are dropped.
- `benchRoutes` and `benchRequests` send fixed requests (`path`, `init`) built before the run; `expectPage` fails a
  status of 400 or more, so a `304` passes but cannot be asked for.
- A rejected `fetch` (`TypeError: fetch failed`) propagates as a plain error: `runBench` prints only its message and
  stack, without section, scenario or cause.
- `benchWrites` has `prepare` / `setup` (`prepareStep`) and undoes each sample with the journal (#2084);
  `benchRequests` has neither.
- `Measurement` durations: `coldMs`, `warmMs`, `ms`; `Metric` the same; the report prints a fixed column list.

## Findings

- Node's `fetch` (undici) resolves when the response head arrives; the time until then is the time to the first byte
  (plus the head). Measured in the same `send`, it costs nothing extra.
- An undici failure is `TypeError("fetch failed", { cause })`; the cause carries `code` (`ECONNREFUSED`,
  `UND_ERR_SOCKET`, `ECONNRESET`) and a message; a failed connection to several addresses is an `AggregateError` whose
  `errors[0]` has the code.
- Whether the server still runs: the child's `exitCode` / `signalCode` are set once it exits; `pid` is known (#2072).
- `Headers` iterate as lower-case names; `Object.fromEntries(response.headers)` keeps one value per name (joined).
- A request built per sample needs the client for an untimed read (the current `ETag`): a request function given the
  client covers it, and a helper `withCurrentCopy` can be such a function.
