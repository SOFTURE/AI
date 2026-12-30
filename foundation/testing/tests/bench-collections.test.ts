import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  emptyCollections,
  formatCollections,
  formatJsonReport,
  formatReport,
  readCollectionKind,
  readCollectionsFile,
  recordCollection,
  runBench,
  startCollectionWatch,
  type BenchServerHandle,
  type CollectionsReport,
} from "@softure-ai/testing/bench";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "bench-collections-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The report after the pauses, each `[kind flag, ms]` as a `gc` entry gives them. */
function record(pauses: readonly (readonly [number, number])[], threshold?: number): CollectionsReport {
  return pauses.reduce((report, [flag, ms]) => recordCollection(report, readCollectionKind(flag), ms), emptyCollections(threshold));
}

describe("the collection totals (#2111)", () => {
  it("counts short, full and incremental pauses, their time, the longest pause and the pauses over the threshold", () => {
    const report = record([
      [1, 2.5],
      [1, 3.5],
      [4, 60],
      [8, 1],
      [16, 0.5],
      [1, 51],
    ]);
    expect(report).toEqual({
      short: { count: 3, ms: 57 },
      full: { count: 1, ms: 60 },
      incremental: { count: 2, ms: 1.5 },
      longestPauseMs: 60,
      pauseThresholdMs: 50,
      pausesOverThreshold: 2,
    });
    expect(formatCollections(report)).toBe(
      "Server collections: 3 short (57 ms in all), 1 full (60 ms in all), 2 incremental (1.5 ms in all); the longest pause 60 ms, 2 over 50 ms.",
    );
  });

  it("prints the issue's line without incremental pauses, and counts an unknown kind with them", () => {
    const report = record(
      [
        [1, 13_965],
        [4, 1_207],
      ],
      50,
    );
    expect(formatCollections(report)).toBe("Server collections: 1 short (13965 ms in all), 1 full (1207 ms in all); the longest pause 13965 ms, 2 over 50 ms.");
    expect(readCollectionKind(32)).toBe("incremental");
    expect(readCollectionKind(undefined)).toBe("incremental");
    expect(formatCollections(emptyCollections(20))).toBe("Server collections: 0 short (0 ms in all), 0 full (0 ms in all); the longest pause 0 ms, 0 over 20 ms.");
    expect(() => emptyCollections(-1)).toThrow("pauseThresholdMs must be a number of 0 or more, got -1.");
  });

  it("reads the file a watch wrote, nothing where none was written, and refuses another file", async () => {
    expect(await readCollectionsFile(join(root, "absent.json"))).toBeUndefined();
    await writeFile(join(root, "other.json"), '{"short":1}');
    await expect(readCollectionsFile(join(root, "other.json"))).rejects.toThrow(`${join(root, "other.json")} is not a collections report.`);
  });
});

describe("startCollectionWatch (#2111)", () => {
  it("writes the totals at once, while the process runs and on stop, through a file beside it", async () => {
    const file = join(root, "collections.json");
    const watch = startCollectionWatch({ file, pauseThresholdMs: 0, intervalMs: 20 });
    expect(await readCollectionsFile(file)).toEqual(emptyCollections(0));
    let keep: object[] = [];
    for (let index = 0; index < 2_000_000; index += 1) {
      keep.push({ index });
      if (keep.length > 100_000) keep = [];
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
    watch.stop();
    const written = await readCollectionsFile(file);
    expect(written).toEqual(watch.read());
    expect(written?.short.count).toBeGreaterThan(0);
    const pauses = (written?.short.count ?? 0) + (written?.full.count ?? 0) + (written?.incremental.count ?? 0);
    expect(written?.pausesOverThreshold).toBeLessThanOrEqual(pauses);
    expect(written?.longestPauseMs).toBeLessThanOrEqual((written?.short.ms ?? 0) + (written?.full.ms ?? 0) + (written?.incremental.ms ?? 0));
    expect(await readdir(root)).toEqual(["collections.json"]);
  });

  it("a stop right after an interval write neither throws nor leaves an older report (#2158)", async () => {
    const watches = [];
    for (let round = 0; round < 200; round += 1) {
      const file = join(root, `collections-${String(round)}.json`);
      const watch = startCollectionWatch({ file, intervalMs: 1 });
      await new Promise((resolve) => setTimeout(resolve, 2 + (round % 4)));
      expect(() => {
        watch.stop();
      }).not.toThrow();
      watches.push({ file, watch });
    }
    // Writes still in flight when a stop ran would land now.
    await new Promise((resolve) => setTimeout(resolve, 20));
    for (const { file, watch } of watches) {
      expect(await readCollectionsFile(file)).toEqual(watch.read());
    }
    expect((await readdir(root)).filter((name) => name.endsWith(".next"))).toEqual([]);
  });
});

describe("the collections in the report (#2111)", () => {
  const collections = record([
    [1, 3],
    [4, 70],
  ]);

  it("prints the line under the memory limit and keeps the numbers in the JSON report", () => {
    const result = {
      cpuReferenceMs: 1,
      memoryLimit: { limitMb: 512, enforcedBy: "cgroup v2" as const, peakMb: 300, oomKills: 0 },
      collections,
      measurements: [],
      violations: [],
    };
    expect(formatReport(result).split("\n").slice(0, 3)).toEqual([
      "CPU reference: 1.0 ms",
      "Server memory limit: 512 MB (cgroup v2): peak 300 MB, 0 out-of-memory kill(s): it stayed inside.",
      "Server collections: 1 short (3 ms in all), 1 full (70 ms in all); the longest pause 70 ms, 1 over 50 ms.",
    ]);
    expect((JSON.parse(formatJsonReport(result)) as { collections: unknown }).collections).toEqual(collections);
    expect(formatReport({ cpuReferenceMs: 1, measurements: [], violations: [] })).not.toContain("collections");
  });

  it("runBench reads the server's collections after it stopped, also beside a kill for memory", async () => {
    const reads: string[] = [];
    const server = (oomKills: number): BenchServerHandle => {
      let stopped = false;
      return {
        request: () => Promise.reject(new Error("refused")),
        stop: () => {
          stopped = true;
          return Promise.resolve();
        },
        readMemoryLimit: () => Promise.resolve({ limitMb: 64, enforcedBy: "cgroup v1", oomKills }),
        readCollections: () => {
          reads.push(stopped ? "after stop" : "before stop");
          return Promise.resolve(collections);
        },
      };
    };
    const section = {
      section: "routes",
      labels: ["routes"],
      needsServer: true,
      run: () => Promise.resolve([]),
    };
    const out: string[] = [];
    const ok = await runBench({ budgets: [], sections: [section], startServer: () => Promise.resolve(server(0)), checkDatabase: false, measureCpuReference: () => 1, write: (text) => out.push(text), writeError: () => undefined }, []);
    expect(ok).toBe(0);
    expect(out[0]?.split("\n")[2]).toBe(formatCollections(collections));
    expect(reads).toEqual(["after stop"]);
    const err: string[] = [];
    const failing = { ...section, run: () => Promise.reject(new Error("fetch failed")) };
    const failed = await runBench({ budgets: [], sections: [failing], startServer: () => Promise.resolve(server(1)), checkDatabase: false, measureCpuReference: () => 1, write: () => undefined, writeError: (text) => err.push(text) }, []);
    expect(failed).toBe(2);
    expect(err.slice(0, 3)).toEqual([
      "Benchmark could not measure: fetch failed",
      "Server memory limit: 64 MB (cgroup v1): peak unknown, 1 out-of-memory kill(s): it did not stay inside.",
      formatCollections(collections),
    ]);
  });
});
