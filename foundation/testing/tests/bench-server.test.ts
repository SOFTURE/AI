import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { benchRequests, benchRoutes, benchWrites, runBench, startBenchServer, withCurrentCopy } from "@softure-ai/testing/bench";
import { hasTaskset } from "../src/bench/process-info.js";
import { installStatementCounter } from "@softure-ai/testing/pg";
import { startWireDatabase, type WireDatabase } from "./wire-database.js";

const PACKAGE_DIR = join(import.meta.dirname, "..");
const REPOSITORY_DIR = join(PACKAGE_DIR, "../..");
const SERVER_SCRIPT = join(import.meta.dirname, "fixtures/bench-server/server.mjs");
const PORT = 3_731;

let wire: WireDatabase;
let preload: string;
let collectionsPreload: string;
let bundleDir: string;

beforeAll(async () => {
  wire = await startWireDatabase();
  bundleDir = mkdtempSync(join(tmpdir(), "softure-bench-server-"));
  // The preload from source, as a file Node can --import: bundled with `pg` left external, as the package ships it.
  await build({
    entryPoints: [join(PACKAGE_DIR, "src/pg/preload.ts")],
    outfile: join(bundleDir, "preload.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["pg"],
    logLevel: "silent",
  });
  preload = pathToFileURL(join(bundleDir, "preload.mjs")).href;
  await build({
    entryPoints: [join(PACKAGE_DIR, "src/bench/collections-preload.ts")],
    outfile: join(bundleDir, "collections-preload.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "silent",
  });
  collectionsPreload = pathToFileURL(join(bundleDir, "collections-preload.mjs")).href;
});

afterAll(async () => {
  await wire.close();
  rmSync(bundleDir, { recursive: true, force: true });
});

function start(options: { preload?: string; timeout?: number } = {}) {
  return startBenchServer({
    script: SERVER_SCRIPT,
    port: PORT,
    cwd: REPOSITORY_DIR,
    env: { WIRE_PORT: String(wire.port) },
    preload: options.preload ?? preload,
    timeout: options.timeout,
  });
}

async function isListening(): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${String(PORT)}/`);
    return true;
  } catch {
    return false;
  }
}

describe("startBenchServer (#2051)", () => {
  it("returns the status, body bytes and the statements of each request, one at a time", async () => {
    const server = await start();
    try {
      const [three, none, failed] = await Promise.all([
        server.request("/page?queries=3&bytes=2048", { cookie: "session=a" }),
        server.request("/page?queries=0&bytes=5"),
        server.request("/fail"),
      ]);
      expect([three.status, three.bytes, three.statements]).toEqual([200, 2048, 3]);
      expect([none.status, none.bytes, none.statements]).toEqual([200, 5, 0]);
      expect([failed.status, failed.bytes, failed.statements]).toEqual([500, 6, 0]);
      expect(three.ms).toBeGreaterThan(0);
    } finally {
      await server.stop();
    }
    expect(await isListening()).toBe(false);
  });

  it("fails to start when the server does not answer the count, and leaves nothing on the port", async () => {
    const missing = pathToFileURL(join(PACKAGE_DIR, "tests/fixtures/bench-server/no-preload.mjs")).href;
    await expect(start({ preload: missing, timeout: 3_000 })).rejects.toThrow(/exited/);
    expect(await isListening()).toBe(false);
  });

  it("refuses a taken port", async () => {
    const server = await start();
    try {
      await expect(start()).rejects.toThrow(`Port ${String(PORT)} is taken`);
    } finally {
      await server.stop();
    }
  });
});

describe("runBench with the benchmarked server (#2051)", () => {
  it("measures pages and an in-process write with real statement counts", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const readStatements = installStatementCounter({ pg });
    const pool = new pg.Pool({ host: "127.0.0.1", port: wire.port, user: "postgres", database: "postgres", max: 1 });
    try {
      const code = await runBench(
        {
          checkDatabase: false,
          budgets: [{ id: "B5", title: "statements per page", section: "route", metric: "statements", limit: 2 }],
          sections: [
            benchRoutes({ routes: [{ name: "home", path: "/page?queries=2&bytes=100" }, { name: "heavy", path: "/page?queries=4" }], touch: () => undefined }),
            benchWrites({
              writes: [
                {
                  name: "save",
                  run: async () => {
                    const client = await pool.connect();
                    try {
                      await client.query("begin");
                      await client.query("select 1");
                      await client.query("commit");
                    } finally {
                      client.release();
                    }
                  },
                },
              ],
            }),
          ],
          readStatements,
          startServer: () => start(),
          measureCpuReference: () => 1,
          write: (text) => out.push(text),
          writeError: (text) => err.push(text),
        },
        ["--runs", "1", "--json"],
      );
      expect(err).toEqual([]);
      expect(code).toBe(1);
      const report = JSON.parse(out.join("")) as { measurements: { name: string; statements?: number; bytes?: number }[]; violations: { name: string; value: number }[] };
      expect(report.measurements.map(({ name, statements, bytes }) => ({ name, statements, bytes }))).toEqual([
        { name: "home", statements: 2, bytes: 100 },
        { name: "heavy", statements: 4, bytes: 10 },
        { name: "save", statements: 3, bytes: undefined },
      ]);
      expect(report.violations.map(({ name, value }) => [name, value])).toEqual([["heavy", 4]]);
    } finally {
      await pool.end();
    }
    expect(await isListening()).toBe(false);
  });
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const hasProc = existsSync("/proc/self/status");

describe("startBenchServer: bodies and the server's process (#2072)", () => {
  it("returns the body of a POST only when the request asks for it", async () => {
    const server = await start();
    try {
      const init = { method: "POST", body: '["a",1]', headers: { "next-action": "abc" } };
      const read = await server.request("/echo", { ...init, readBody: true });
      const unread = await server.request("/echo", init);
      expect(JSON.parse(read.body ?? "")).toEqual({ action: "abc", body: '["a",1]' });
      expect([read.status, read.statements, read.bytes]).toEqual([200, 0, Buffer.byteLength(read.body ?? "")]);
      expect(unread.body).toBeUndefined();
    } finally {
      await server.stop();
    }
  });

  it("returns the server's pid, pins it where taskset runs and stops its busy neighbours with it", async () => {
    const server = await startBenchServer({
      script: SERVER_SCRIPT,
      port: PORT,
      cwd: REPOSITORY_DIR,
      env: { WIRE_PORT: String(wire.port) },
      preload,
      cpus: "0",
      neighbours: { cpus: "0", count: 2 },
    });
    const pids = [server.pid, ...server.neighbourPids];
    try {
      expect(server.neighbourPids).toHaveLength(2);
      expect(pids.map(isAlive)).toEqual([true, true, true]);
      expect(server.pinnedCpus).toBe(hasTaskset() ? "0" : undefined);
      const peak = server.readPeakMemoryMb();
      if (hasProc) expect(peak).toBeGreaterThan(10);
      else expect(peak).toBeUndefined();
    } finally {
      await server.stop();
    }
    expect(pids.map(isAlive)).toEqual([false, false, false]);
  });

  it("runs the server under a memory limit, in a control group where one can be made (#2084)", async () => {
    const server = await startBenchServer({
      script: SERVER_SCRIPT,
      port: PORT,
      cwd: REPOSITORY_DIR,
      env: { WIRE_PORT: String(wire.port) },
      preload,
      memoryLimitMb: 512,
    });
    const pid = server.pid;
    try {
      expect((await server.request("/")).status).toBe(200);
    } finally {
      await server.stop();
    }
    expect(isAlive(pid)).toBe(false);
    const limit = await server.readMemoryLimit();
    expect(limit?.limitMb).toBe(512);
    if (limit?.enforcedBy === "none") {
      expect(limit).toEqual({ limitMb: 512, enforcedBy: "none" });
    } else {
      expect(["cgroup v1", "cgroup v2"]).toContain(limit?.enforcedBy);
      expect(limit?.oomKills ?? 0).toBe(0);
    }
  });

  it("falls back to Node's heap limit where no control group can be made (#2084)", async () => {
    const server = await startBenchServer({
      script: SERVER_SCRIPT,
      port: PORT,
      cwd: REPOSITORY_DIR,
      env: { WIRE_PORT: String(wire.port) },
      preload,
      memoryLimitMb: 300,
      memoryGroup: { procRoot: join(tmpdir(), "softure-bench-no-proc") },
    });
    try {
      if (hasProc) expect(readFileSync(`/proc/${String(server.pid)}/cmdline`, "utf8").split("\0")).toContain("--max-old-space-size=300");
      expect(await server.readMemoryLimit()).toEqual({ limitMb: 300, enforcedBy: "none" });
    } finally {
      await server.stop();
    }
  });

  it("refuses a malformed processor list before it starts anything", async () => {
    await expect(startBenchServer({ script: SERVER_SCRIPT, port: PORT, preload, cpus: "0-" })).rejects.toThrow('Processor list "0-" is not like "0-1,3".');
    expect(await isListening()).toBe(false);
  });
});

describe("startBenchServer: first byte, headers and a request without an answer (#2090)", () => {
  it("measures the first byte of a streamed page before its last byte and returns the headers", async () => {
    const server = await start();
    try {
      const page = await server.request("/stream?delay=200");
      expect([page.status, page.bytes, page.headers?.["content-type"]]).toEqual([200, "<frame><content>".length, "text/html"]);
      expect(page.firstByteMs).toBeGreaterThan(0);
      expect(page.ms - (page.firstByteMs ?? 0)).toBeGreaterThan(150);
      expect(server.readProcess()).toEqual({ pid: server.pid, running: true });
    } finally {
      await server.stop();
    }
  });

  it("benchmarks a conditional request that follows the ETag after a write, and its first byte", async () => {
    const out: string[] = [];
    const err: string[] = [];
    let prepared = 0;
    const code = await runBench(
      {
        checkDatabase: false,
        budgets: [],
        sections: [
          benchRequests({
            section: "copy",
            requests: [
              {
                name: "current",
                prepare: async () => {
                  prepared += 1;
                  const response = await fetch(`http://127.0.0.1:${String(PORT)}/copy`, { method: "POST" });
                  await response.arrayBuffer();
                },
                request: withCurrentCopy({ path: "/copy" }),
              },
            ],
          }),
        ],
        startServer: () => start(),
        measureCpuReference: () => 1,
        write: (text) => out.push(text),
        writeError: (text) => err.push(text),
      },
      ["--runs", "2", "--json"],
    );
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(prepared).toBe(2);
    const report = JSON.parse(out.join("")) as { measurements: { name: string; bytes?: number; firstByteMs?: { samples: number } }[] };
    expect(report.measurements.map(({ name, bytes, firstByteMs }) => [name, bytes, firstByteMs?.samples])).toEqual([["current", 0, 2]]);
  });

  it("fails naming the request, the cause and the server's exit when the server dies mid-request", async () => {
    const out: string[] = [];
    const err: string[] = [];
    let pid = 0;
    const code = await runBench(
      {
        checkDatabase: false,
        budgets: [],
        sections: [benchRoutes({ routes: [{ name: "crash", path: "/exit" }], touch: () => undefined })],
        startServer: async () => {
          const server = await start();
          pid = server.pid;
          return server;
        },
        measureCpuReference: () => 1,
        write: (text) => out.push(text),
        writeError: (text) => err.push(text),
      },
      ["--runs", "1"],
    );
    expect(code).toBe(2);
    expect(err[0]).toMatch(
      new RegExp(`^Benchmark could not measure: route crash: GET /exit got no answer: fetch failed \\((UND_ERR_SOCKET|ECONNRESET)[^)]*\\); the server's process ${String(pid)} exited with code 3\\.$`),
    );
  });
});

describe("startBenchServer: the server's garbage collections (#2111)", () => {
  it("watches the server's collections when asked and answers the final totals after it stopped", async () => {
    const server = await startBenchServer({
      script: SERVER_SCRIPT,
      port: PORT,
      cwd: REPOSITORY_DIR,
      env: { WIRE_PORT: String(wire.port) },
      preload,
      collections: { preload: collectionsPreload, pauseThresholdMs: 0 },
    });
    let running: Awaited<ReturnType<typeof server.readCollections>>;
    try {
      if (hasProc) {
        const imports = readFileSync(`/proc/${String(server.pid)}/cmdline`, "utf8").split("\0").filter((arg) => arg === "--import");
        expect(imports).toHaveLength(2);
      }
      for (let index = 0; index < 3; index += 1) expect((await server.request("/allocate?objects=2000000")).status).toBe(200);
      running = await server.readCollections();
      expect(running?.pauseThresholdMs).toBe(0);
    } finally {
      await server.stop();
    }
    const final = await server.readCollections();
    expect(final?.short.count).toBeGreaterThan(0);
    expect(final?.short.count).toBeGreaterThanOrEqual(running?.short.count ?? 0);
    const pauses = (final?.short.count ?? 0) + (final?.full.count ?? 0) + (final?.incremental.count ?? 0);
    expect(final?.pausesOverThreshold).toBeLessThanOrEqual(pauses);
    expect(final?.longestPauseMs).toBeGreaterThan(0);
    // Final: the same answer after the watch's folder is gone.
    expect(await server.readCollections()).toEqual(final);
  });

  it("starts no watch unless asked", async () => {
    const server = await start();
    try {
      if (hasProc) expect(readFileSync(`/proc/${String(server.pid)}/cmdline`, "utf8").split("\0").filter((arg) => arg === "--import")).toHaveLength(1);
      expect(await server.readCollections()).toBeUndefined();
    } finally {
      await server.stop();
    }
    await expect(startBenchServer({ script: SERVER_SCRIPT, port: PORT, preload, collections: { pauseThresholdMs: Number.NaN } })).rejects.toThrow(
      "pauseThresholdMs must be a number of 0 or more, got NaN.",
    );
  });
});
