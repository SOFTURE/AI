import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it } from "vitest";
import {
  benchRequests,
  benchRoutes,
  describeCause,
  formatReport,
  openUndoJournal,
  runBench,
  withCurrentCopy,
  type BenchConfig,
  type BenchProcessState,
  type BenchServerHandle,
  type PageRequest,
  type PageResponse,
} from "@softure-ai/testing/bench";

/** A clock that advances by `step` ms on every read. */
function steppingClock(step: number): () => number {
  let time = 0;
  return () => (time += step);
}

interface FakeServer extends BenchServerHandle {
  readonly requests: { path: string; init: PageRequest | undefined }[];
}

/** A client whose answer to the n-th request comes from `answer(n, path, init)`. */
function fakeServer(answer: (call: number, path: string, init: PageRequest | undefined) => Partial<PageResponse>, state?: BenchProcessState): FakeServer {
  const server: FakeServer = {
    requests: [],
    request(path, init) {
      server.requests.push({ path, init });
      const call = server.requests.length;
      try {
        return Promise.resolve({ ms: 10 + call, status: 200, bytes: 100, statements: 1, ...answer(call, path, init) });
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
    stop: () => Promise.resolve(),
    ...(state === undefined ? {} : { readProcess: () => state }),
  };
  return server;
}

async function run<S extends string>(config: Omit<BenchConfig<S>, "write" | "writeError">, argv: string[] = ["--runs", "2", "--json"]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runBench(
    { checkDatabase: false, measureCpuReference: () => 42, now: steppingClock(5), ...config, write: (text) => out.push(text), writeError: (text) => err.push(text) },
    argv,
  );
  return { code, out: out.join("\n"), err };
}

function fetchFailed(code: string, message: string): TypeError {
  return new TypeError("fetch failed", { cause: Object.assign(new Error(message), { code }) });
}

describe("time to the first byte (#2090)", () => {
  it("summarizes cold and warm first bytes of pages and budgets them", async () => {
    const server = fakeServer((call) => ({ firstByteMs: call * 2 }));
    const result = await run({
      budgets: [{ id: "B1", title: "first byte", section: "route", metric: "firstByteColdMs", limit: 3 }],
      sections: [benchRoutes({ routes: [{ name: "home", path: "/" }], touch: () => undefined })],
      startServer: () => Promise.resolve(server),
    });
    expect(result.err).toEqual([]);
    expect(result.code).toBe(1);
    const report = JSON.parse(result.out) as { measurements: Record<string, unknown>[]; violations: Record<string, unknown>[] };
    expect(report.measurements).toEqual([
      {
        section: "route",
        name: "home",
        coldMs: { median: 12, min: 11, max: 13, samples: 2 },
        warmMs: { median: 13, min: 12, max: 14, samples: 2 },
        firstByteColdMs: { median: 4, min: 2, max: 6, samples: 2 },
        firstByteWarmMs: { median: 6, min: 4, max: 8, samples: 2 },
        statements: 1,
        bytes: 100,
      },
    ]);
    expect(report.violations).toEqual([{ id: "B1", title: "first byte", section: "route", metric: "firstByteColdMs", name: "home", value: 4, limit: 3 }]);
  });

  it("measures one first byte without touch and prints first-byte columns only when measured", async () => {
    const result = await run(
      {
        budgets: [],
        sections: [
          benchRequests({ section: "api", requests: [{ name: "list", path: "/api/list" }] }),
        ],
        startServer: () => Promise.resolve(fakeServer(() => ({ firstByteMs: 3 }))),
      },
      ["--runs", "1"],
    );
    expect(result.out.split("\n").slice(2, 5)).toEqual([
      "section  name  cold ms  warm ms  ms  1st byte ms  statements  rows  bytes  budgets",
      "-------  ----  -------  -------  --  -----------  ----------  ----  -----  -------",
      "api      list                    11  3.0          1                 100    ok",
    ]);
    const without = formatReport({ cpuReferenceMs: 1, measurements: [{ section: "api", name: "list", ms: { median: 11, min: 11, max: 11, samples: 1 } }], violations: [] });
    expect(without.split("\n")[2]).toBe("section  name  cold ms  warm ms  ms  statements  rows  bytes  budgets");
  });

  it("leaves the first byte out when the client does not report it for every response", async () => {
    const result = await run({
      budgets: [],
      sections: [benchRequests({ section: "api", requests: [{ name: "list", path: "/api/list" }] })],
      startServer: () => Promise.resolve(fakeServer((call) => (call === 1 ? { firstByteMs: 3 } : {}))),
    });
    const report = JSON.parse(result.out) as { measurements: Record<string, unknown>[] };
    expect(Object.keys(report.measurements[0] ?? {})).toEqual(["section", "name", "ms", "statements", "bytes"]);
  });
});

describe("requests built per sample and withCurrentCopy (#2090)", () => {
  it("reads the ETag untimed before every request and sends If-None-Match expecting 304", async () => {
    let version = 1;
    const server = fakeServer((_, path, init) => {
      const etag = `"v${String(version)}"`;
      if (init?.headers?.["if-none-match"] === etag) return { status: 304, bytes: 0, ms: 0.4 };
      return { headers: { etag } };
    });
    const result = await run({
      budgets: [],
      sections: [
        benchRequests({
          section: "copy",
          cookie: "session=a",
          touch: () => void (version += 1),
          requests: [{ name: "tasks", request: withCurrentCopy({ path: "/api/tasks", init: { headers: { accept: "application/json" } } }) }],
        }),
      ],
      startServer: () => Promise.resolve(server),
    });
    expect(result.err).toEqual([]);
    expect(result.code).toBe(0);
    expect(server.requests.map(({ path, init }) => [path, init?.cookie, init?.headers?.["if-none-match"] ?? null])).toEqual([
      ["/api/tasks", "session=a", null],
      ["/api/tasks", "session=a", '"v2"'],
      ["/api/tasks", "session=a", null],
      ["/api/tasks", "session=a", '"v2"'],
      ["/api/tasks", "session=a", null],
      ["/api/tasks", "session=a", '"v3"'],
      ["/api/tasks", "session=a", null],
      ["/api/tasks", "session=a", '"v3"'],
    ]);
    const report = JSON.parse(result.out) as { measurements: Record<string, unknown>[] };
    expect(report.measurements).toEqual([
      {
        section: "copy",
        name: "tasks",
        coldMs: { median: 0.4, min: 0.4, max: 0.4, samples: 2 },
        warmMs: { median: 0.4, min: 0.4, max: 0.4, samples: 2 },
        statements: 1,
        bytes: 0,
      },
    ]);
  });

  it("fails a scenario whose answer has no ETag, and one that answers 200 where 304 was expected", async () => {
    const noEtag = await run({
      budgets: [],
      sections: [benchRequests({ section: "copy", requests: [{ name: "tasks", request: withCurrentCopy({ path: "/api/tasks" }) }] })],
      startServer: () => Promise.resolve(fakeServer(() => ({}))),
    });
    expect([noEtag.code, noEtag.err]).toEqual([
      2,
      ["Benchmark could not measure: copy tasks: the request could not be built: /api/tasks answered 200 without an ETag, so no conditional request can be built."],
    ]);
    const stale = await run({
      budgets: [],
      sections: [benchRequests({ section: "copy", requests: [{ name: "tasks", request: withCurrentCopy({ path: "/api/tasks" }) }] })],
      startServer: () => Promise.resolve(fakeServer(() => ({ headers: { etag: '"v1"' } }))),
    });
    expect([stale.code, stale.err]).toEqual([2, ["Benchmark could not measure: copy tasks: the server answered 200, expected 304."]]);
  });
});

describe("a request without an answer (#2090)", () => {
  it.each<[string, BenchProcessState | undefined, string]>([
    ["running", { pid: 41, running: true }, "; the server's process 41 is running"],
    ["exited", { pid: 41, running: false, exitCode: 1 }, "; the server's process 41 exited with code 1"],
    ["killed", { pid: 41, running: false, signal: "SIGKILL" }, "; the server's process 41 was killed by SIGKILL"],
    ["unknown", undefined, ""],
  ])("names the section, scenario, request, cause and the server's process (%s)", async (_, state, process) => {
    const server = fakeServer(() => {
      throw fetchFailed("ECONNREFUSED", "connect ECONNREFUSED 127.0.0.1:3100");
    }, state);
    const result = await run({
      budgets: [],
      sections: [benchRequests({ section: "mcp", requests: [{ name: "tool", path: "/api/mcp", init: { method: "POST" } }] })],
      startServer: () => Promise.resolve(server),
    });
    expect([result.code, result.err[0]]).toEqual([
      2,
      `Benchmark could not measure: mcp tool: POST /api/mcp got no answer: fetch failed (ECONNREFUSED: connect ECONNREFUSED 127.0.0.1:3100)${process}.`,
    ]);
  });

  it("reads the code of an aggregated cause, an own code, or the message alone", () => {
    const aggregated = new TypeError("fetch failed", { cause: new AggregateError([Object.assign(new Error("connect ECONNREFUSED ::1:3100"), { code: "ECONNREFUSED" })]) });
    expect(describeCause(aggregated)).toBe("fetch failed (ECONNREFUSED: connect ECONNREFUSED ::1:3100)");
    expect(describeCause(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }))).toBe("socket hang up (ECONNRESET)");
    expect(describeCause(new Error("fetch failed"))).toBe("fetch failed");
    expect(describeCause("down")).toBe("down");
  });
});

describe("prepare and setup on benchRequests (#2090)", () => {
  let database: PGlite | undefined;

  afterEach(async () => {
    await database?.close();
    database = undefined;
  });

  it("prepares every sample untimed and undoes it with the journal, counting the rows it wrote", async () => {
    const db = await PGlite.create();
    database = db;
    await db.exec("CREATE TABLE offers (id serial PRIMARY KEY, title text NOT NULL); INSERT INTO offers (title) VALUES ('seed');");
    const journal = await openUndoJournal(db);
    const seen: number[] = [];
    // The "server" writes one row per request, as an HTTP write would.
    const server = fakeServer(() => ({}));
    const request = server.request.bind(server);
    server.request = async (path, init) => {
      const counted = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM offers");
      seen.push(counted.rows[0]?.n ?? -1);
      await db.query("INSERT INTO offers (title) VALUES ('chosen')");
      return request(path, init);
    };
    const setups: number[] = [];
    const result = await run({
      budgets: [],
      journal,
      sections: [
        benchRequests({
          section: "save",
          requests: [
            {
              name: "choose",
              path: "/offers/choose",
              init: { method: "POST" },
              prepare: "INSERT INTO offers (title) VALUES ('offered')",
              setup: () => Promise.resolve(void setups.push(seen.length)),
              check: () => undefined,
            },
          ],
        }),
      ],
      startServer: () => Promise.resolve(server),
    });
    expect(result.err).toEqual([]);
    expect(result.code).toBe(0);
    expect(seen).toEqual([2, 2, 2]);
    expect(setups).toEqual([0, 1, 2]);
    const report = JSON.parse(result.out) as { measurements: { rows?: number }[] };
    expect(report.measurements.map(({ rows }) => rows)).toEqual([1]);
    expect((await db.query<{ title: string }>("SELECT title FROM offers ORDER BY id")).rows.map((row) => row.title)).toEqual(["seed"]);
  });
});
