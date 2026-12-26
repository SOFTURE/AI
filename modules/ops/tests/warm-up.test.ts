// The start gate against a real HTTP server: what it requests, how it counts, and that it never rejects.
import { isWarmingUp, resetHealthState, runWarmUp, type OpsLogFields, type WarmUpPlan } from "@softure-ai/ops/server";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly cookie: string | undefined;
}

interface TestServer {
  readonly baseUrl: string;
  readonly seen: Seen[];
}

const servers: Server[] = [];

async function startServer(answer: (request: IncomingMessage, response: ServerResponse) => void): Promise<TestServer> {
  const seen: Seen[] = [];
  const server = createServer((request, response) => {
    seen.push({ method: request.method ?? "", path: request.url ?? "", cookie: request.headers.cookie });
    answer(request, response);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${String(port)}`,
    seen,
  };
}

function captureLogger() {
  const lines: { level: "info" | "warn"; message: string; fields: OpsLogFields | undefined }[] = [];
  return {
    lines,
    logger: {
      info: (message: string, fields?: OpsLogFields) => lines.push({ level: "info", message, fields }),
      warn: (message: string, fields?: OpsLogFields) => lines.push({ level: "warn", message, fields }),
    },
  };
}

/** A port nothing listens on: bound once, then closed. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe("runWarmUp", () => {
  afterEach(async () => {
    resetHealthState();
    await Promise.all(
      servers.splice(0).map((server) => {
        // A request the test left unanswered would hold close() until its keep-alive runs out.
        server.closeAllConnections();
        return new Promise((resolve) => server.close(resolve));
      }),
    );
  });

  it("waits for the server, requests each path once in order and logs one line", async () => {
    const server = await startServer((request, response) => {
      if (request.url === "/old") {
        response.writeHead(307, { location: "/new" }).end();
        return;
      }
      response.writeHead(request.url?.startsWith("/missing") === true ? 404 : 200).end("page");
    });
    const { lines, logger } = captureLogger();
    let closed = 0;
    const summary = await runWarmUp({
      baseUrl: server.baseUrl,
      logger,
      openPlan: (baseUrl) => {
        expect(baseUrl).toBe(server.baseUrl);
        return Promise.resolve({
          requests: [
            { path: "/dashboard", headers: { cookie: "session=warm" } },
            { path: "/old" },
            { path: "/missing" },
            { path: "/missing?probe=1", expect: [404] },
            { path: "/head", method: "HEAD" },
          ],
          close: () => ((closed += 1), Promise.resolve()),
        });
      },
    });
    expect(server.seen).toEqual([
      { method: "GET", path: "/api/health", cookie: undefined },
      { method: "GET", path: "/dashboard", cookie: "session=warm" },
      { method: "GET", path: "/old", cookie: undefined },
      { method: "GET", path: "/missing", cookie: undefined },
      { method: "GET", path: "/missing?probe=1", cookie: undefined },
      { method: "HEAD", path: "/head", cookie: undefined },
    ]);
    expect(summary).toEqual({ durationMs: expect.any(Number) as number, warmed: 4, failed: 1, skipped: 0 });
    expect(closed).toBe(1);
    expect(lines).toEqual([{ level: "warn", message: "server.warmed_up", fields: summary }]);
  });

  it("logs info when every request is warmed", async () => {
    const server = await startServer((_request, response) => response.writeHead(200).end());
    const { lines, logger } = captureLogger();
    await runWarmUp({ baseUrl: server.baseUrl, logger, openPlan: () => Promise.resolve({ requests: [{ path: "/" }] }) });
    expect(lines.map(({ level, message }) => [level, message])).toEqual([["info", "server.warmed_up"]]);
  });

  it("keeps polling until the server listens", async () => {
    const port = await freePort();
    const { logger } = captureLogger();
    const warmUp = runWarmUp({
      baseUrl: `http://127.0.0.1:${String(port)}`,
      logger,
      readyIntervalMs: 20,
      openPlan: () => Promise.resolve({ requests: [{ path: "/" }] }),
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(isWarmingUp()).toBe(true);
    const late = createServer((_request, response) => response.writeHead(200).end());
    servers.push(late);
    await new Promise<void>((resolve) => late.listen(port, "127.0.0.1", resolve));
    const summary = await warmUp;
    expect(summary.warmed).toBe(1);
    expect(isWarmingUp()).toBe(false);
  });

  it("gives up without rejecting when the server never answers", async () => {
    const port = await freePort();
    const { lines, logger } = captureLogger();
    let opened = 0;
    const summary = await runWarmUp({
      baseUrl: `http://127.0.0.1:${String(port)}`,
      logger,
      totalTimeoutMs: 200,
      readyIntervalMs: 20,
      openPlan: () => ((opened += 1), Promise.resolve({ requests: [{ path: "/" }] })),
    });
    expect(opened).toBe(0);
    expect(summary).toMatchObject({ warmed: 0, failed: 0, skipped: 0 });
    expect(lines).toEqual([
      { level: "warn", message: "server.warmed_up", fields: { ...summary, problem: "server_not_answering" } },
    ]);
    expect(isWarmingUp()).toBe(false);
  });

  it("does not reject when the plan cannot be opened, and logs only the error kind", async () => {
    const server = await startServer((_request, response) => response.writeHead(200).end());
    const { lines, logger } = captureLogger();
    const summary = await runWarmUp({
      baseUrl: server.baseUrl,
      logger,
      openPlan: () => Promise.reject(new RangeError("sign-in failed: secret detail")),
    });
    expect(summary).toMatchObject({ warmed: 0, failed: 0, skipped: 0 });
    expect(lines[0]?.fields).toMatchObject({ problem: "plan_not_opened" });
    expect(isWarmingUp()).toBe(false);
  });

  it("counts a request past its own time limit as failed and goes on", async () => {
    const server = await startServer((request, response) => {
      if (request.url === "/slow") return; // never answers
      response.writeHead(200).end();
    });
    const summary = await runWarmUp({
      baseUrl: server.baseUrl,
      logger: captureLogger().logger,
      requestTimeoutMs: 100,
      openPlan: () => Promise.resolve({ requests: [{ path: "/slow" }, { path: "/fast" }] }),
    });
    expect(summary).toMatchObject({ warmed: 1, failed: 1, skipped: 0 });
  });

  it("skips what is left once the total limit runs out, and still closes the plan", async () => {
    const server = await startServer((request, response) => {
      if (request.url === "/slow") return;
      response.writeHead(200).end();
    });
    let closed = 0;
    const plan: WarmUpPlan = {
      requests: [{ path: "/slow" }, { path: "/a" }, { path: "/b" }],
      close: () => ((closed += 1), Promise.resolve()),
    };
    const started = Date.now();
    const summary = await runWarmUp({
      baseUrl: server.baseUrl,
      logger: captureLogger().logger,
      totalTimeoutMs: 300,
      openPlan: () => Promise.resolve(plan),
    });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(summary).toMatchObject({ warmed: 0, failed: 1, skipped: 2 });
    expect(closed).toBe(1);
  });

  it("does not reject when closing the plan fails", async () => {
    const server = await startServer((_request, response) => response.writeHead(200).end());
    const { lines, logger } = captureLogger();
    const summary = await runWarmUp({
      baseUrl: server.baseUrl,
      logger,
      openPlan: () => Promise.resolve({ requests: [{ path: "/" }], close: () => Promise.reject(new Error("sign-out")) }),
    });
    expect(summary).toMatchObject({ warmed: 1 });
    expect(lines[0]).toMatchObject({ level: "warn", fields: { problem: "plan_not_closed" } });
  });

  it("stays warming until the last of two overlapping runs ends", async () => {
    const server = await startServer((_request, response) => response.writeHead(200).end());
    let releaseSecond: () => void = () => undefined;
    const second = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    const first = runWarmUp({ baseUrl: server.baseUrl, logger: captureLogger().logger, openPlan: () => Promise.resolve({ requests: [] }) });
    const other = runWarmUp({
      baseUrl: server.baseUrl,
      logger: captureLogger().logger,
      openPlan: () => second.then(() => ({ requests: [] })),
    });
    await first;
    expect(isWarmingUp()).toBe(true);
    releaseSecond();
    await other;
    expect(isWarmingUp()).toBe(false);
  });

  it("writes one console line by default", async () => {
    const server = await startServer((_request, response) => response.writeHead(200).end());
    const logged: unknown[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => logged.push(...args);
    try {
      await runWarmUp({ baseUrl: server.baseUrl, openPlan: () => Promise.resolve({ requests: [{ path: "/" }] }) });
    } finally {
      console.log = original;
    }
    expect(logged).toEqual([expect.stringMatching(/^@softure-ai\/ops: server\.warmed_up durationMs=\d+ warmed=1 failed=0 skipped=0$/)]);
  });
});
