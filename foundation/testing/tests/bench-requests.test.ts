import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  benchRequests,
  formatJsonReport,
  formatReport,
  parseCpuList,
  readPeakMemoryMb,
  readServerActionIds,
  runBench,
  serverActionRequest,
  type BenchConfig,
  type BenchServerHandle,
  type PageRequest,
} from "@softure-ai/testing/bench";

/** A clock that advances by `step` ms on every read. */
function steppingClock(step: number): () => number {
  let time = 0;
  return () => (time += step);
}

interface FakeServer extends BenchServerHandle {
  readonly requests: { path: string; init: PageRequest | undefined }[];
}

function fakeServer(options: { status?: number; body?: string; peakMemoryMb?: number } = {}): FakeServer {
  const server: FakeServer = {
    requests: [],
    request(path, init) {
      server.requests.push({ path, init });
      const call = server.requests.length;
      return Promise.resolve({
        ms: 10 + call,
        status: options.status ?? 200,
        bytes: 100 + call,
        statements: call,
        ...(init?.readBody === true ? { body: options.body ?? '{"ok":true}' } : {}),
      });
    },
    stop: () => Promise.resolve(),
    ...(options.peakMemoryMb === undefined ? {} : { readPeakMemoryMb: () => options.peakMemoryMb }),
  };
  return server;
}

async function run<S extends string>(config: Omit<BenchConfig<S>, "write" | "writeError">, argv: string[] = []) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runBench(
    { checkDatabase: false, measureCpuReference: () => 42, now: steppingClock(5), ...config, write: (text) => out.push(text), writeError: (text) => err.push(text) },
    argv,
  );
  return { code, out, err };
}

const TOOL = { name: "tool", path: "/api/mcp", init: { method: "POST", body: '{"jsonrpc":"2.0"}', headers: { "content-type": "application/json" } } };

describe("benchRequests (#2072)", () => {
  it("checks one answer outside the measurement, then measures cold and warm with the last cold request's counts", async () => {
    const server = fakeServer();
    const touches: number[] = [];
    const bodies: string[] = [];
    const result = await run(
      {
        budgets: [],
        sections: [
          benchRequests({
            section: "mcp",
            cookie: "session=a",
            touch: () => void touches.push(server.requests.length),
            requests: [{ ...TOOL, check: (body) => void bodies.push(body) }],
          }),
        ],
        startServer: () => Promise.resolve(server),
      },
      ["--runs", "2", "--json"],
    );
    expect(result.err).toEqual([]);
    expect(result.code).toBe(0);
    expect(bodies).toEqual(['{"ok":true}']);
    expect(touches).toEqual([1, 3]);
    expect(server.requests.map(({ path, init }) => [path, init?.method, init?.cookie, init?.readBody])).toEqual([
      ["/api/mcp", "POST", "session=a", true],
      ["/api/mcp", "POST", "session=a", undefined],
      ["/api/mcp", "POST", "session=a", undefined],
      ["/api/mcp", "POST", "session=a", undefined],
      ["/api/mcp", "POST", "session=a", undefined],
    ]);
    const report = JSON.parse(result.out.join("")) as { measurements: Record<string, unknown>[] };
    expect(report.measurements).toEqual([
      {
        section: "mcp",
        name: "tool",
        coldMs: { median: 13, min: 12, max: 14, samples: 2 },
        warmMs: { median: 14, min: 13, max: 15, samples: 2 },
        statements: 4,
        bytes: 104,
      },
    ]);
  });

  it("measures one duration without touch and keeps a request's own cookie", async () => {
    const server = fakeServer();
    const result = await run(
      {
        budgets: [],
        sections: [benchRequests({ section: "action", cookie: "session=a", requests: [{ name: "save", path: "/settings", init: { method: "POST", cookie: "session=b" } }] })],
        startServer: () => Promise.resolve(server),
      },
      ["--runs", "1", "--json"],
    );
    expect(server.requests.map(({ init }) => init?.cookie)).toEqual(["session=b"]);
    const report = JSON.parse(result.out.join("")) as { measurements: Record<string, unknown>[] };
    expect(report.measurements).toEqual([{ section: "action", name: "save", ms: { median: 11, min: 11, max: 11, samples: 1 }, statements: 1, bytes: 101 }]);
  });

  it.each([
    ["returns a message", (body: string) => (body.includes("isError") ? "the tool answered isError" : undefined)],
    [
      "throws",
      (body: string) => {
        if (body.includes("isError")) throw new Error("the tool answered isError");
      },
    ],
  ])("fails the section (exit 2) when the check %s, before any measured request", async (_, check) => {
    const server = fakeServer({ body: '{"isError":true}' });
    const result = await run({ budgets: [], sections: [benchRequests({ section: "mcp", requests: [{ ...TOOL, check }] })], startServer: () => Promise.resolve(server) });
    expect(result.code).toBe(2);
    expect(result.err).toEqual(["Benchmark could not measure: mcp tool: the check refused the answer: the tool answered isError"]);
    expect(server.requests).toHaveLength(1);
  });

  it("fails on an error status of the checked call, naming the request", async () => {
    const result = await run({
      budgets: [],
      sections: [benchRequests({ section: "mcp", requests: [{ ...TOOL, check: () => undefined }] })],
      startServer: () => Promise.resolve(fakeServer({ status: 403 })),
    });
    expect([result.code, result.err]).toEqual([2, ["Benchmark could not measure: mcp tool: the server answered 403."]]);
  });
});

describe("the server's peak memory in the report (#2072)", () => {
  it("prints the peak the server reports before it stops, in the table and in JSON", async () => {
    const sections = [benchRequests({ section: "mcp", requests: [TOOL] })];
    const table = await run({ budgets: [], sections, startServer: () => Promise.resolve(fakeServer({ peakMemoryMb: 187.25 })) }, ["--runs", "1"]);
    expect(table.out.join("\n").split("\n").slice(0, 2)).toEqual(["CPU reference: 42.0 ms", "Server peak memory: 187.3 MB"]);
    const json = await run({ budgets: [], sections, startServer: () => Promise.resolve(fakeServer({ peakMemoryMb: 187.25 })) }, ["--runs", "1", "--json"]);
    expect((JSON.parse(json.out.join("")) as { peakMemoryMb: number }).peakMemoryMb).toBe(187.25);
  });

  it("prints no memory line when the server reports none", () => {
    const result = { cpuReferenceMs: 1, measurements: [], violations: [] };
    expect(formatReport(result).split("\n")[1]).toBe("");
    expect(JSON.parse(formatJsonReport(result))).toEqual({ cpuReferenceMs: 1, measurements: [], violations: [] });
  });
});

describe("processor lists and peak memory (#2072)", () => {
  it("reads a taskset list in order without repeats", () => {
    expect(parseCpuList("0-2,1,5")).toEqual([0, 1, 2, 5]);
    expect(parseCpuList(" 3 ")).toEqual([3]);
  });

  it.each([
    ["", 'Processor list "" is not like "0-1,3".'],
    ["a", 'Processor list "a" is not like "0-1,3".'],
    ["3-1", 'Processor list "3-1" has a range that runs backwards.'],
  ])("refuses %j", (list, message) => {
    expect(() => parseCpuList(list)).toThrow(message);
  });

  let procRoot: string | undefined;
  afterEach(() => {
    if (procRoot !== undefined) rmSync(procRoot, { recursive: true, force: true });
    procRoot = undefined;
  });

  function writeProcess(root: string, pid: number, parent: number, peakKb: number | undefined): void {
    mkdirSync(join(root, String(pid)));
    writeFileSync(join(root, String(pid), "stat"), `${String(pid)} (next-server (v16)) S ${String(parent)} 1 1 0`);
    writeFileSync(join(root, String(pid), "status"), `Name:\tnext-server\n${peakKb === undefined ? "" : `VmHWM:\t  ${String(peakKb)} kB\n`}VmRSS:\t 1 kB\n`);
  }

  it("sums the peak of a process and its descendants found by parent pid, in MB", () => {
    const root = (procRoot = mkdtempSync(join(tmpdir(), "softure-proc-")));
    writeProcess(root, 100, 1, 102_400);
    writeProcess(root, 101, 100, 51_200);
    writeProcess(root, 102, 101, 1_024);
    writeProcess(root, 200, 1, 999_999);
    writeProcess(root, 103, 100, undefined);
    mkdirSync(join(root, "self"));
    expect(readPeakMemoryMb(100, root)).toBe(151);
    expect(readPeakMemoryMb(200, root)).toBe(976.6);
    expect(readPeakMemoryMb(300, root)).toBeUndefined();
  });
});

describe("server actions (#2072)", () => {
  let buildDir: string | undefined;
  afterEach(() => {
    if (buildDir !== undefined) rmSync(buildDir, { recursive: true, force: true });
    buildDir = undefined;
  });

  it("maps <file>#<export> to the action id and leaves out entries without both names", async () => {
    const dir = (buildDir = mkdtempSync(join(tmpdir(), "softure-next-")));
    mkdirSync(join(dir, "server"));
    writeFileSync(
      join(dir, "server/server-reference-manifest.json"),
      JSON.stringify({
        node: {
          "7f01": { workers: {}, layer: {}, filename: "app/settings/actions.ts", exportedName: "saveSettings" },
          "7f02": { workers: {}, layer: {}, filename: "app/tasks/actions.ts", exportedName: "addTask" },
          "7f03": { workers: {}, layer: {} },
        },
        edge: {},
      }),
    );
    expect([...(await readServerActionIds(dir))]).toEqual([
      ["app/settings/actions.ts#saveSettings", "7f01"],
      ["app/tasks/actions.ts#addTask", "7f02"],
    ]);
  });

  it("fails naming the manifest when the build has none or it is not a manifest", async () => {
    const dir = (buildDir = mkdtempSync(join(tmpdir(), "softure-next-")));
    const path = join(dir, "server/server-reference-manifest.json");
    await expect(readServerActionIds(dir)).rejects.toThrow(`Could not read the server actions from ${path}:`);
    mkdirSync(join(dir, "server"));
    writeFileSync(path, "[]");
    await expect(readServerActionIds(dir)).rejects.toThrow(`${path} has no "node" actions: is it a Next.js server reference manifest?`);
  });

  it("builds the POST a browser sends for an action", () => {
    expect(serverActionRequest({ id: "7f01", page: "/settings", args: [{ name: "x" }, 2], cookie: "session=a" })).toEqual({
      path: "/settings",
      init: {
        method: "POST",
        headers: { "next-action": "7f01", accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
        body: '[{"name":"x"},2]',
        cookie: "session=a",
      },
    });
    expect(serverActionRequest({ id: "7f02", page: "/" }).init.body).toBe("[]");
  });
});
