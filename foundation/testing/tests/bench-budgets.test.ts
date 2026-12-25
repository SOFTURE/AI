import { describe, expect, it } from "vitest";
import {
  assertLocalPostgres,
  checkLocalPostgres,
  findViolations,
  measureCpuReferenceMs,
  summarize,
  timeMs,
  type Budget,
  type Measurement,
} from "@softure-ai/testing/bench";

describe("summarize", () => {
  it("returns the middle sample of an odd count with the range", () => {
    expect(summarize([30, 10, 20])).toEqual({ median: 20, min: 10, max: 30, samples: 3 });
  });

  it("averages the two middle samples of an even count", () => {
    expect(summarize([4, 1, 3, 2])).toEqual({ median: 2.5, min: 1, max: 4, samples: 4 });
  });

  it("summarizes one sample as itself", () => {
    expect(summarize([7])).toEqual({ median: 7, min: 7, max: 7, samples: 1 });
  });

  it("refuses an empty list", () => {
    expect(() => summarize([])).toThrow("summarize: no samples to summarize");
  });
});

describe("timeMs", () => {
  it("returns the clock's difference around an awaited run", async () => {
    const ticks = [100, 142.5];
    let ran = false;
    const ms = await timeMs(
      async () => {
        await Promise.resolve();
        ran = true;
      },
      () => ticks.shift() ?? Number.NaN,
    );
    expect(ran).toBe(true);
    expect(ms).toBe(42.5);
  });
});

describe("measureCpuReferenceMs", () => {
  it("returns a finite, non-negative median", () => {
    const reference = measureCpuReferenceMs({ iterations: 1_000, runs: 3 });
    expect(Number.isFinite(reference)).toBe(true);
    expect(reference).toBeGreaterThanOrEqual(0);
  });
});

type Section = "route" | "write";

const summary = (median: number) => ({ median, min: median, max: median, samples: 1 });

const BUDGETS: readonly Budget<Section>[] = [
  { id: "B1", title: "cold page", section: "route", metric: "coldMs", limit: 400 },
  { id: "B4", title: "HTML size", section: "route", metric: "bytes", limit: 350_000, overrides: { "/setup": 450_000 } },
  { id: "B6", title: "write statements", section: "write", metric: "statements", limit: 25 },
];

describe("findViolations", () => {
  it("lists every measurement over its section's budget, durations judged by the median", () => {
    const measurements: Measurement<Section>[] = [
      { section: "route", name: "/home", coldMs: summary(401), bytes: 10 },
      { section: "route", name: "/list", coldMs: { median: 300, min: 100, max: 900, samples: 3 } },
      { section: "write", name: "save", statements: 26 },
    ];
    expect(findViolations(measurements, BUDGETS).map(({ budget, name, value, limit }) => [budget.id, name, value, limit])).toEqual([
      ["B1", "/home", 401, 400],
      ["B6", "save", 26, 25],
    ]);
  });

  it("passes a value equal to its limit", () => {
    expect(findViolations([{ section: "write", name: "save", statements: 25 }], BUDGETS)).toEqual([]);
  });

  it("judges a name with an override by its own limit", () => {
    const measurements: Measurement<Section>[] = [
      { section: "route", name: "/setup", bytes: 400_000 },
      { section: "route", name: "/other", bytes: 400_000 },
    ];
    expect(findViolations(measurements, BUDGETS).map((violation) => [violation.name, violation.limit])).toEqual([["/other", 350_000]]);
  });

  it("does not judge a measurement without the budget's metric or of another section", () => {
    const measurements: Measurement<Section>[] = [
      { section: "route", name: "/home" },
      { section: "write", name: "save", bytes: 999_999 },
    ];
    expect(findViolations(measurements, BUDGETS)).toEqual([]);
  });

  it("returns nothing for no measurements", () => {
    expect(findViolations([], BUDGETS)).toEqual([]);
  });
});

describe("checkLocalPostgres", () => {
  it.each(["localhost", "127.0.0.1", "[::1]"])("accepts a Postgres on %s", (host) => {
    const url = `postgres://bench:secret@${host}:5432/app`;
    expect(checkLocalPostgres(url, "development")).toEqual({ ok: true, url });
  });

  it("accepts the postgresql:// scheme", () => {
    expect(checkLocalPostgres("postgresql://localhost/app", undefined).ok).toBe(true);
  });

  it("refuses production whatever the URL", () => {
    expect(checkLocalPostgres("postgres://localhost/app", "production")).toEqual({
      ok: false,
      reason: "NODE_ENV is production: a benchmark never runs there.",
    });
  });

  it("refuses a missing or empty URL", () => {
    expect(checkLocalPostgres(undefined, undefined)).toEqual({ ok: false, reason: "DATABASE_URL is not set." });
    expect(checkLocalPostgres("", undefined)).toEqual({ ok: false, reason: "DATABASE_URL is not set." });
  });

  it("refuses a database that is not Postgres", () => {
    expect(checkLocalPostgres("mysql://localhost/app", undefined)).toEqual({
      ok: false,
      reason: "DATABASE_URL is not postgres:// or postgresql://: a benchmark counts statements on node-postgres.",
    });
  });

  it("refuses a remote host, naming the host but not the password", () => {
    const check = checkLocalPostgres("postgres://bench:secret@db.example.com:5432/app", undefined);
    expect(check).toEqual({ ok: false, reason: 'DATABASE_URL points at "db.example.com": a benchmark runs only against a local Postgres.' });
  });

  it("refuses a URL it cannot parse", () => {
    expect(checkLocalPostgres("postgres://[bad", undefined)).toEqual({ ok: false, reason: "DATABASE_URL is not a valid URL." });
  });
});

describe("assertLocalPostgres", () => {
  it("returns the URL of a local Postgres", () => {
    expect(assertLocalPostgres("postgres://localhost/app", "test")).toBe("postgres://localhost/app");
  });

  it("throws with the reason and never the URL", () => {
    const run = (): string => assertLocalPostgres("postgres://bench:secret@db.example.com/app", "test");
    expect(run).toThrow('Benchmark database refused: DATABASE_URL points at "db.example.com"');
    expect(run).not.toThrow(/secret/);
  });
});
