import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startIsolatedServer, type IsolatedServer } from "@softure-ai/testing/playwright";
import { hasChromium } from "./chromium.js";

const FIXTURE_DIR = join(import.meta.dirname, "fixtures/isolated-server");
const SERVER_SCRIPT = join(FIXTURE_DIR, "server.mjs");
const START = [process.execPath, SERVER_SCRIPT] as const;

const started: IsolatedServer[] = [];
const blockers: Server[] = [];
const tempDirs: string[] = [];

/** Below the ephemeral ranges (Linux 32768-60999, macOS 49152-65535), so no outgoing connection holds these ports. */
const PORT_RANGE = { first: 20_000, last: 32_000 } as const;
/** The widest block a test uses: portBase up to portBase + 3. */
const PORT_BLOCK = 4;

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

/** A port base whose block is free right now and outside the ephemeral range, so a parallel suite cannot take it. */
async function freePortBase(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const base = PORT_RANGE.first + Math.floor(Math.random() * (PORT_RANGE.last - PORT_RANGE.first - PORT_BLOCK));
    const ports = Array.from({ length: PORT_BLOCK }, (_, offset) => base + offset);
    if ((await Promise.all(ports.map(isPortFree))).every(Boolean)) return base;
  }
  throw new Error(`freePortBase found no free block of ${String(PORT_BLOCK)} ports in ${String(PORT_RANGE.first)}-${String(PORT_RANGE.last)}`);
}

async function start(options: Parameters<typeof startIsolatedServer>[0], parallelIndex = 0): Promise<IsolatedServer> {
  const server = await startIsolatedServer(options, parallelIndex);
  started.push(server);
  return server;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  await Promise.all(started.splice(0).map((server) => server.stop()));
  await Promise.all(blockers.splice(0).map((blocker) => new Promise((resolve) => blocker.close(resolve))));
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("startIsolatedServer", () => {
  it("starts the server on portBase + parallelIndex with prepare's environment and waits until it answers", async () => {
    const portBase = await freePortBase();
    const server = await start(
      {
        portBase,
        start: START,
        env: { EXTRA: "from-options", WORKER_MARKER: "overridden", START_DELAY_MS: "600" },
        prepare: ({ parallelIndex, port, baseURL }) => ({ WORKER_MARKER: `${String(parallelIndex)}:${String(port)}:${baseURL}` }),
      },
      2,
    );
    const port = portBase + 2;
    expect(server).toMatchObject({ parallelIndex: 2, port, baseURL: `http://127.0.0.1:${String(port)}` });
    expect(server.env).toEqual({ EXTRA: "from-options", WORKER_MARKER: `2:${String(port)}:http://127.0.0.1:${String(port)}`, START_DELAY_MS: "600", PORT: String(port) });
    const page = await (await fetch(server.baseURL)).text();
    expect(page).toContain(`"port":"${String(port)}"`);
    expect(page).toContain(`"extra":"from-options"`);
  });

  it("counts a redirect on the health path as up", async () => {
    const server = await start({ portBase: await freePortBase(), start: START, healthPath: "/redirect" });
    expect((await fetch(`${server.baseURL}/redirect`, { redirect: "manual" })).status).toBe(307);
  });

  it("stops the whole process group, a child that ignores SIGTERM included, and frees the port", { timeout: 20_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "isolated-server-"));
    tempDirs.push(dir);
    const pidFile = join(dir, "child.pid");
    const portBase = await freePortBase();
    const server = await startIsolatedServer({ portBase, start: START, env: { CHILD_PID_FILE: pidFile } }, 0);
    const childPid = Number(readFileSync(pidFile, "utf8"));
    expect(isAlive(childPid)).toBe(true);
    await server.stop();
    await expect.poll(() => isAlive(childPid), { timeout: 5_000 }).toBe(false);
    started.push(await startIsolatedServer({ portBase, start: START }, 0));
  });

  it("fails at once with the server's output when it exits before it answers", async () => {
    const startedAt = Date.now();
    await expect(start({ portBase: await freePortBase(), start: START, env: { EXIT_EARLY: "1" } })).rejects.toThrow(
      /server\.mjs on port \d+ exited \(code 3\) before http:\/\/127\.0\.0\.1:\d+\/ answered:\ndatabase migration failed/,
    );
    expect(Date.now() - startedAt).toBeLessThan(5_000);
  });

  it("fails naming the URL when the server does not answer within the timeout, and stops it", async () => {
    await expect(start({ portBase: await freePortBase(), start: START, env: { START_DELAY_MS: "60000" }, timeout: 800 })).rejects.toThrow(
      /did not answer http:\/\/127\.0\.0\.1:\d+\/ within 800 ms/,
    );
  });

  it("refuses a port that is already taken instead of checking a stale server's health", async () => {
    const portBase = await freePortBase();
    const blocker = createServer();
    blockers.push(blocker);
    await new Promise<void>((resolve) => blocker.listen(portBase + 1, "127.0.0.1", resolve));
    let prepared = false;
    await expect(
      start({
        portBase,
        start: START,
        prepare: () => {
          prepared = true;
        },
      }, 1),
    ).rejects.toThrow(`Port ${String(portBase + 1)} is taken`);
    expect(prepared).toBe(false);
  });

  it("refuses an empty command", async () => {
    await expect(start({ portBase: await freePortBase(), start: [] })).rejects.toThrow(/isolatedServer\.start needs a command/);
  });
});

interface JsonReport {
  stats: { expected: number; unexpected: number };
  suites: { specs: { tests: { results: { parallelIndex: number; status: string; annotations: { type: string; description: string }[] }[] }[] }[] }[];
}

describe.skipIf(!hasChromium)("the isolatedServer worker option", () => {
  it("gives each Playwright worker its own server and points baseURL at it", { timeout: 60_000 }, async () => {
    const portBase = await freePortBase();
    const cli = join(import.meta.dirname, "../../../node_modules/@playwright/test/cli.js");
    const run = spawn(process.execPath, [cli, "test", "-c", join(FIXTURE_DIR, "playwright.config.ts")], {
      env: { ...process.env, PORT_BASE: String(portBase) },
    });
    let stdout = "";
    let stderr = "";
    run.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    run.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    const code = await new Promise<number | null>((resolve) => run.on("close", resolve));
    const report = JSON.parse(stdout) as JsonReport;
    expect(report.stats, stderr).toMatchObject({ expected: 4, unexpected: 0 });
    expect(code).toBe(0);
    const ports = report.suites.flatMap((suite) => suite.specs.flatMap((spec) => spec.tests.flatMap((test) => test.results.map((result) => result.annotations.find((note) => note.type === "port")?.description))));
    expect(new Set(ports)).toEqual(new Set([String(portBase), String(portBase + 1)]));
  });
});
