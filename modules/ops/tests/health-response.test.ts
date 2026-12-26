// What `/api/health` answers, tested the way an app tests it: a plain call with a config, no Next,
// no request scope, no registry and no mock of `next/server`.
import { closeHealthDatabases, createHealthResponse, isWarmingUp, resetHealthState, runWarmUp } from "@softure-ai/ops/server";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createConfig, failingCheck, passingCheck } from "./support.js";

describe("createHealthResponse", () => {
  let errors: unknown[][];
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(async () => {
    await database.close();
  });

  beforeEach(() => {
    errors = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    resetHealthState();
    await closeHealthDatabases();
  });

  it("answers 200, only the status and no-store when the database and every check pass", async () => {
    const response = await createHealthResponse(
      createConfig({ modules: [passingCheck], ops: { getDatabase: () => Promise.resolve(database.db) } }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("answers 503 and reveals nothing when the app's getDatabase fails", async () => {
    const getDatabase = () => Promise.reject(new RangeError("pool closed: secret detail"));
    const response = await createHealthResponse(createConfig({ ops: { getDatabase } }));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(errors).toEqual([['health check "database" failed: could not open the database: RangeError']]);
  });

  it("lists every check with detail: checks", async () => {
    const response = await createHealthResponse(
      createConfig({
        modules: [passingCheck],
        ops: { detail: "checks", checks: { "app.queue": failingCheck }, getDatabase: () => Promise.resolve(database.db) },
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "unavailable",
      checks: { database: "ok", "module-1": "ok", "app.queue": "failed" },
    });
  });

  it("shares one run of the checks between concurrent requests on Node", async () => {
    let runs = 0;
    const countingCheck = () => {
      runs += 1;
      return passingCheck(undefined as never);
    };
    const config = createConfig({ modules: [countingCheck], ops: { getDatabase: () => Promise.resolve(database.db) } });
    const responses = await Promise.all([createHealthResponse(config), createHealthResponse(config)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(runs).toBe(1);
  });

  it("runs the checks per request on Cloudflare Workers, which forbid awaiting another request's I/O", async () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    try {
      let runs = 0;
      const countingCheck = () => {
        runs += 1;
        return passingCheck(undefined as never);
      };
      const config = createConfig({ modules: [countingCheck], ops: { getDatabase: () => Promise.resolve(database.db) } });
      const responses = await Promise.all([createHealthResponse(config), createHealthResponse(config)]);
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect(runs).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("throws a setup error when the ops module is not enabled", async () => {
    await expect(createHealthResponse(createConfig({ ops: null }))).rejects.toThrow(
      "GET /api/health: the ops module is not enabled; add ops() to modules in softure.config.ts",
    );
  });

  describe("steady checks", () => {
    function countingCheck(counter: { runs: number }, passes = true) {
      return () => {
        counter.runs += 1;
        return passes ? passingCheck(undefined as never) : failingCheck(undefined as never);
      };
    }

    it("runs a steady check until the first 200 of the process, then skips it", async () => {
      const steady = { runs: 0 };
      const always = { runs: 0 };
      const config = createConfig({
        modules: [countingCheck(steady), countingCheck(always)],
        ops: { steady: ["module-1"], detail: "checks", getDatabase: () => Promise.resolve(database.db) },
      });
      const first = await createHealthResponse(config);
      expect(await first.json()).toEqual({ status: "ok", checks: { database: "ok", "module-1": "ok", "module-2": "ok" } });
      const second = await createHealthResponse(config);
      expect(second.status).toBe(200);
      expect(await second.json()).toEqual({ status: "ok", checks: { database: "ok", "module-2": "ok" } });
      await createHealthResponse(config);
      expect(steady.runs).toBe(1);
      expect(always.runs).toBe(3);
    });

    it("keeps running steady checks while no answer has passed", async () => {
      const steady = { runs: 0 };
      const config = createConfig({
        modules: [countingCheck(steady), failingCheck],
        ops: { steady: ["module-1"], getDatabase: () => Promise.resolve(database.db) },
      });
      expect((await createHealthResponse(config)).status).toBe(503);
      expect((await createHealthResponse(config)).status).toBe(503);
      expect(steady.runs).toBe(2);
    });

    it("still fails on a check that is not steady after the first pass", async () => {
      let isHealthy = true;
      const config = createConfig({
        modules: [passingCheck, () => (isHealthy ? passingCheck(undefined as never) : failingCheck(undefined as never))],
        ops: { steady: ["module-1"], detail: "checks", getDatabase: () => Promise.resolve(database.db) },
      });
      expect((await createHealthResponse(config)).status).toBe(200);
      isHealthy = false;
      const response = await createHealthResponse(config);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: "unavailable", checks: { database: "ok", "module-2": "failed" } });
    });

    it("runs a steady app check until the first pass too", async () => {
      const steady = { runs: 0 };
      const config = createConfig({
        ops: { steady: ["app.tables"], checks: { "app.tables": countingCheck(steady) }, getDatabase: () => Promise.resolve(database.db) },
      });
      await createHealthResponse(config);
      await createHealthResponse(config);
      expect(steady.runs).toBe(1);
    });

    it("runs every check on every probe without steady", async () => {
      const always = { runs: 0 };
      const config = createConfig({ modules: [countingCheck(always)], ops: { getDatabase: () => Promise.resolve(database.db) } });
      await createHealthResponse(config);
      await createHealthResponse(config);
      expect(always.runs).toBe(2);
    });
  });

  describe("while a warm-up runs", () => {
    it("answers 503 starting without opening the database or running a check", async () => {
      let opened = 0;
      let runs = 0;
      const config = createConfig({
        modules: [() => ((runs += 1), passingCheck(undefined as never))],
        ops: { detail: "checks", getDatabase: () => ((opened += 1), Promise.resolve(database.db)) },
      });
      let release: () => void = () => undefined;
      const planOpened = new Promise<void>((resolve) => {
        release = resolve;
      });
      // The plan never resolves before the probe below: the warm-up is still running.
      const warmUp = runWarmUp({
        baseUrl: "http://127.0.0.1:1",
        readyPath: "/",
        openPlan: () => planOpened.then(() => ({ requests: [] })),
        totalTimeoutMs: 300,
        readyIntervalMs: 20,
        logger: { info: () => undefined, warn: () => undefined },
      });
      expect(isWarmingUp()).toBe(true);
      const response = await createHealthResponse(config);
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ status: "starting" });
      expect([opened, runs]).toEqual([0, 0]);
      release();
      await warmUp;
      expect(isWarmingUp()).toBe(false);
      expect((await createHealthResponse(config)).status).toBe(200);
    });
  });
});
