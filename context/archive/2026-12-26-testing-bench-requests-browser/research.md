---
change_id: testing-bench-requests-browser
status: archived
---

# Research: bench requests, browser, server process, server action ids

## What exists (testing 0.10.0)

- `src/bench/sections.ts`: `benchRoutes` (GET pages, cold/warm, statements and bytes of the last cold request),
  `benchWrites` (in-process handlers), `benchCalls` (`call: () => Promise<unknown>`, no bytes, statements only of this
  process). `BenchClient.request(path, { cookie?, method?, body?, headers? })` returns `{ ms, status, bytes, statements }`
  and already sends any method and body, but drops the body.
- `src/bench/server.ts`: `startBenchServer` spawns `process.execPath` with the statement counter preload as the leader
  of its own group (`detached`), so `child.pid` is the server's pid. It returns `{ baseURL, request, stop }`; the pid is
  not exposed. `runBench` sees the server only as `BenchServerHandle` (`BenchClient` + `stop`).
- `src/bench/report.ts`: one table plus the CPU reference line; JSON `{ cpuReferenceMs, measurements, violations }`.
- `src/playwright/cdp.ts`: `openChromiumSession(page, helper)` (type imports only), reusable for CPU throttling.
- `tests/chromium.ts`: browser tests run on `PLAYWRIGHT_CHROMIUM_PATH` or Playwright's build, skip without either.

## Findings

- A server action over HTTP is `POST <page>` with `next-action: <id>`, `accept: text/x-component` and a JSON array body
  (what `encodeReply` sends for plain arguments, `text/plain;charset=UTF-8`). The id comes from
  `.next/server/server-reference-manifest.json`: `node[id] = { filename, exportedName, ... }` (Next.js 16.4).
- `taskset -c <list> <command>` execs the command in place, so the spawned pid stays the server's pid. `taskset` is in
  util-linux on Linux and absent on macOS: detect it once with `taskset -V`.
- `VmHWM` in `/proc/<pid>/status` is the peak resident set in kB. Next renames its process (`next-server`), so children
  are found by parent pid (`/proc/<pid>/stat` field 4), not by command line.
- Playwright `request.sizes()` gives `responseBodySize` as received (encoded), so the compressed script and style of a
  load is the sum over `requestfinished` events of resource type `script` and `stylesheet`.
- CPU slowdown is CDP `Emulation.setCPUThrottlingRate { rate }` (Chromium only). Under a strict CSP a string predicate
  for `waitForFunction` is refused; a function predicate is not.
