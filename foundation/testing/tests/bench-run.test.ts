import { describe, expect, it } from "vitest";
import {
  assertBenchCoverage,
  benchCalls,
  benchRoutes,
  benchWrites,
  findBenchCoverageGaps,
  formatReport,
  parseBenchArgs,
  runBench,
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
  stopped: number;
}

function fakeServer(answer: (path: string, call: number) => { ms: number; status?: number; bytes?: number; statements?: number }): FakeServer {
  const server: FakeServer = {
    requests: [],
    stopped: 0,
    request(path, init) {
      server.requests.push({ path, init });
      const { ms, status = 200, bytes = 1_000, statements = 3 } = answer(path, server.requests.length);
      return Promise.resolve({ ms, status, bytes, statements });
    },
    stop() {
      server.stopped += 1;
      return Promise.resolve();
    },
  };
  return server;
}

interface Run {
  code: number;
  out: string[];
  err: string[];
}

async function run<S extends string>(config: Omit<BenchConfig<S>, "write" | "writeError">, argv: string[] = []): Promise<Run> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runBench(
    { checkDatabase: false, measureCpuReference: () => 42, now: steppingClock(5), ...config, write: (text) => out.push(text), writeError: (text) => err.push(text) },
    argv,
  );
  return { code, out, err };
}

describe("parseBenchArgs", () => {
  it("defaults to every section, three runs and port 3100", () => {
    expect(parseBenchArgs([])).toEqual({ ok: true, options: { only: [], runs: 3, reportOnly: false, json: false, build: false, port: 3100 } });
  });

  it("reads every flag, in both value forms", () => {
    expect(parseBenchArgs(["--only", "route,/home", "--only=save", "--runs=4", "--report-only", "--json", "--build", "--port", "4000"])).toEqual({
      ok: true,
      options: { only: ["route", "/home", "save"], runs: 4, reportOnly: true, json: true, build: true, port: 4000 },
    });
  });

  it.each([
    [["--runs", "0"], '--runs must be 1 to 4, got "0".'],
    [["--runs", "5"], '--runs must be 1 to 4, got "5".'],
    [["--port", "x"], '--port must be 1 to 65535, got "x".'],
  ])("refuses %j", (argv, error) => {
    expect(parseBenchArgs(argv)).toEqual({ ok: false, error });
  });

  it("refuses an unknown argument and a missing value with the usage", () => {
    const unknown = parseBenchArgs(["--fast"]);
    expect(unknown.ok ? "" : unknown.error).toMatch(/^Unknown argument "--fast"\. Usage: bench /);
    const missing = parseBenchArgs(["--only", "--json"]);
    expect(missing.ok ? "" : missing.error).toMatch(/^--only needs a value\./);
  });
});

describe("benchRoutes", () => {
  it("touches before each cold request, repeats it warm and keeps the cold request's counts", async () => {
    const touches: number[] = [];
    const server = fakeServer((_path, call) => ({ ms: call % 2 === 1 ? 300 + call : 20 + call, statements: call % 2 === 1 ? 6 : 1, bytes: 5_000 }));
    const result = await run(
      {
        budgets: [],
        sections: [benchRoutes({ routes: [{ name: "/home" }, { name: "lists", path: "/lists", cookie: "own=1" }], cookie: "session=a", touch: () => void touches.push(server.requests.length) })],
        startServer: () => Promise.resolve(server),
      },
      ["--runs", "2", "--json"],
    );
    expect(result.code).toBe(0);
    expect(touches).toEqual([0, 2, 4, 6]);
    expect(server.requests.map((request) => [request.path, request.init?.cookie])).toEqual([
      ["/home", "session=a"],
      ["/home", "session=a"],
      ["/home", "session=a"],
      ["/home", "session=a"],
      ["/lists", "own=1"],
      ["/lists", "own=1"],
      ["/lists", "own=1"],
      ["/lists", "own=1"],
    ]);
    const report = JSON.parse(result.out.join("")) as { measurements: unknown[] };
    expect(report.measurements[0]).toEqual({
      section: "route",
      name: "/home",
      coldMs: { median: 302, min: 301, max: 303, samples: 2 },
      warmMs: { median: 23, min: 22, max: 24, samples: 2 },
      statements: 6,
      bytes: 5_000,
    });
    expect(server.stopped).toBe(1);
  });

  it("fails the run (exit 2) on an error status, naming the page", async () => {
    const result = await run({
      budgets: [],
      sections: [benchRoutes({ routes: [{ name: "/broken" }], touch: () => undefined })],
      startServer: () => Promise.resolve(fakeServer(() => ({ ms: 10, status: 500 }))),
    });
    expect(result.code).toBe(2);
    expect(result.err).toEqual(["Benchmark could not measure: route /broken: the server answered 500."]);
  });

  it("fails the run when a sample is under 1 ms: the scenario measured nothing", async () => {
    const result = await run({
      budgets: [],
      sections: [benchRoutes({ routes: [{ name: "/cached" }], touch: () => undefined })],
      startServer: () => Promise.resolve(fakeServer(() => ({ ms: 0.4 }))),
    });
    expect(result.code).toBe(2);
    expect(result.err[0]).toBe(
      "Benchmark could not measure: route /cached: a sample took 0.400 ms, under 1 ms; the scenario measured nothing (a reused input, a cache, a skipped path).",
    );
  });
});

describe("benchWrites", () => {
  it("counts the statements of one call and times the write followed by its page", async () => {
    let statements = 100;
    const prepared: string[] = [];
    const server = fakeServer(() => ({ ms: 40 }));
    const result = await run(
      {
        budgets: [],
        readStatements: () => statements,
        sections: [
          benchWrites({
            cookie: "session=a",
            writes: [
              {
                name: "save review",
                prepare: () => void prepared.push("save review"),
                run: () => {
                  statements += 9;
                  return Promise.resolve();
                },
                page: "/reviews",
              },
            ],
          }),
        ],
        startServer: () => Promise.resolve(server),
      },
      ["--runs", "1", "--json"],
    );
    expect(result.code).toBe(0);
    expect(prepared).toEqual(["save review"]);
    expect(server.requests).toEqual([{ path: "/reviews", init: { cookie: "session=a" } }]);
    const report = JSON.parse(result.out.join("")) as { measurements: unknown[] };
    expect(report.measurements).toEqual([
      { section: "write", name: "save review", ms: { median: 5, min: 5, max: 5, samples: 1 }, statements: 9 },
      { section: "save", name: "save review", ms: { median: 45, min: 45, max: 45, samples: 1 } },
    ]);
  });

  it("fails without a statement counter", async () => {
    const result = await run({ budgets: [], sections: [benchWrites({ writes: [{ name: "w", run: () => Promise.resolve() }] })] });
    expect(result.code).toBe(2);
    expect(result.err[0]).toBe(
      "Benchmark could not measure: write: the section counts statements and no counter is installed (pass readStatements to runBench).",
    );
  });
});

describe("benchCalls", () => {
  it("measures cold and warm with touch, one duration without, and starts no server", async () => {
    let started = 0;
    const result = await run(
      {
        budgets: [],
        sections: [
          benchCalls({ section: "mcp", calls: [{ name: "list_items", call: () => Promise.resolve() }], touch: () => undefined }),
          benchCalls({ section: "getter", calls: [{ name: "totals", call: () => Promise.resolve() }] }),
        ],
        startServer: () => {
          started += 1;
          return Promise.resolve(fakeServer(() => ({ ms: 1 })));
        },
      },
      ["--runs", "1", "--json"],
    );
    expect(started).toBe(0);
    const report = JSON.parse(result.out.join("")) as { measurements: unknown[] };
    const five = { median: 5, min: 5, max: 5, samples: 1 };
    expect(report.measurements).toEqual([
      { section: "mcp", name: "list_items", coldMs: five, warmMs: five },
      { section: "getter", name: "totals", ms: five },
    ]);
  });
});

describe("runBench", () => {
  const budgets = [{ id: "B5", title: "statements per page", section: "route", metric: "statements", limit: 5 }] as const;
  const routes = benchRoutes({ routes: [{ name: "/home" }], touch: () => undefined });

  it("exits 1 when a budget is exceeded and 0 with --report-only, printing the same table", async () => {
    const config = { budgets, sections: [routes], startServer: () => Promise.resolve(fakeServer(() => ({ ms: 50, statements: 6 }))) };
    const exceeded = await run(config, ["--runs", "1"]);
    const reportOnly = await run(config, ["--runs", "1", "--report-only"]);
    expect(exceeded.code).toBe(1);
    expect(reportOnly.code).toBe(0);
    expect(exceeded.out).toEqual(reportOnly.out);
    expect(exceeded.out[0]).toContain("B5 statements 6 > 5");
    expect(exceeded.out[0]).toContain("1 budget line(s) exceeded.");
  });

  it("runs only the sections and scenarios --only names, starting no server for in-process ones", async () => {
    let started = 0;
    const result = await run(
      {
        budgets: [],
        sections: [routes, benchCalls({ section: "mcp", calls: [{ name: "a", call: () => Promise.resolve() }, { name: "b", call: () => Promise.resolve() }] })],
        startServer: () => {
          started += 1;
          return Promise.resolve(fakeServer(() => ({ ms: 10 })));
        },
      },
      ["--runs", "1", "--only", "b", "--json"],
    );
    expect(started).toBe(0);
    expect((JSON.parse(result.out.join("")) as { measurements: { name: string }[] }).measurements.map((m) => m.name)).toEqual(["b"]);
  });

  it("fails when --only matches nothing", async () => {
    const result = await run({ budgets: [], sections: [routes] }, ["--only", "nothing"]);
    expect(result.code).toBe(2);
    expect(result.err).toEqual(["Benchmark could not measure: --only nothing matched no scenario."]);
  });

  it("restores the account after a failed section and fails when row counts differ after the run", async () => {
    const calls: string[] = [];
    let rows = 10;
    const failing = await run({
      budgets: [],
      sections: [benchCalls({ section: "mcp", calls: [{ name: "boom", call: () => Promise.reject(new Error("no table")) }] })],
      restore: () => void calls.push("restore"),
    });
    expect(failing.code).toBe(2);
    expect(failing.err[0]).toBe("Benchmark could not measure: no table");
    expect(calls).toEqual(["restore"]);

    const drifting = await run({
      budgets: [],
      sections: [benchCalls({ section: "mcp", calls: [{ name: "add", call: () => Promise.resolve(void (rows += 1)) }] })],
      snapshot: () => Promise.resolve({ items: rows, users: 2 }),
      restore: () => Promise.resolve(),
    }, ["--runs", "1"]);
    expect(drifting.code).toBe(2);
    expect(drifting.err).toEqual(["Benchmark could not measure: the account was not restored: row counts differ (items 10 -> 11)."]);
  });

  it("runs the build with --build and refuses --build without one", async () => {
    let built = 0;
    const withBuild = await run({ budgets: [], sections: [benchCalls({ section: "c", calls: [{ name: "x", call: () => Promise.resolve() }] })], build: () => Promise.resolve(void (built += 1)) }, ["--build", "--runs", "1"]);
    expect([withBuild.code, built]).toEqual([0, 1]);
    const without = await run({ budgets: [], sections: [] }, ["--build"]);
    expect(without.err).toEqual(["Benchmark could not measure: --build was passed and the benchmark has no build step."]);
  });

  it("refuses a database that is not a local Postgres before anything runs", async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://db.example.com/app";
    try {
      const result = await run({ budgets: [], sections: [], checkDatabase: true });
      expect(result.code).toBe(2);
      expect(result.err[0]).toBe(
        'Benchmark could not measure: Benchmark database refused: DATABASE_URL points at "db.example.com": a benchmark runs only against a local Postgres.',
      );
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });

  it("exits 2 on a usage error", async () => {
    const result = await run({ budgets: [], sections: [] }, ["--runs", "9"]);
    expect([result.code, result.err]).toEqual([2, ['--runs must be 1 to 4, got "9".']]);
  });
});

describe("formatReport", () => {
  it("prints the CPU reference, one aligned table and the verdict", () => {
    const text = formatReport({
      cpuReferenceMs: 41.26,
      measurements: [
        { section: "route", name: "/home", coldMs: { median: 312.4, min: 300, max: 340, samples: 3 }, warmMs: { median: 4.25, min: 4.25, max: 4.25, samples: 1 }, statements: 6, bytes: 2048 },
      ],
      violations: [],
    });
    expect(text.split("\n")).toEqual([
      "CPU reference: 41.3 ms",
      "",
      "section  name   cold ms        warm ms  ms  statements  rows  bytes  budgets",
      "-------  -----  -------------  -------  --  ----------  ----  -----  -------",
      "route    /home  312 (300-340)  4.3          6                 2048   ok",
      "",
      "Budgets hold.",
    ]);
  });
});

describe("benchmark coverage", () => {
  it("lists entries with no scenario and no reason, unknown scenarios and stale exemptions", () => {
    expect(
      findBenchCoverageGaps({
        entries: ["saveReview", "deleteItem", "exportCsv", "rename"],
        scenarios: ["saveReview", "oldHandler", "rename"],
        exemptions: { exportCsv: "streams a file, measured by its e2e", rename: "covered", gone: "removed", deleteItem: " " },
      }),
    ).toEqual({ missing: ["deleteItem"], unknown: ["oldHandler"], staleExemptions: ["deleteItem", "gone", "rename"] });
  });

  it("passes when every entry is covered and throws listing every gap", () => {
    expect(() => assertBenchCoverage({ entries: ["a", "b"], scenarios: ["a"], exemptions: { b: "no database work" } })).not.toThrow();
    expect(() => assertBenchCoverage({ entries: ["a", "b"], scenarios: ["a"] })).toThrow(
      "Benchmark coverage has 1 gap(s):\n- b: no benchmark scenario and no reason for none",
    );
  });
});
