import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StalledFileReporter } from "../stalled-file-reporter.js";

const MINUTE_MS = 60_000;
const ROOT = "/repo";

function moduleAt(path: string): { moduleId: string } {
  return { moduleId: `${ROOT}/${path}` };
}

function startReporter(): { reporter: StalledFileReporter; lines: string[] } {
  const lines: string[] = [];
  const reporter = new StalledFileReporter({ rootDir: ROOT, write: (line) => lines.push(line) });
  reporter.onTestRunStart();
  return { reporter, lines };
}

describe("StalledFileReporter", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("names a file that runs past 5 minutes, with the test it is in", () => {
    const { reporter, lines } = startReporter();
    const hung = moduleAt("tools/a/tests/hang.test.ts");
    reporter.onTestModuleQueued(hung);
    reporter.onTestCaseReady({ module: hung, fullName: "a > spawns a child" });

    vi.advanceTimersByTime(5 * MINUTE_MS);

    expect(lines).toEqual(["Still running after 5 min: tools/a/tests/hang.test.ts (test: a > spawns a child)"]);
    reporter.onTestRunEnd();
  });

  it("says no test is reported when the file hangs outside a test or its worker could not report one", () => {
    const { reporter, lines } = startReporter();
    const hung = moduleAt("tests/repo/import.test.ts");
    reporter.onTestModuleQueued(hung);
    reporter.onTestCaseReady({ module: hung, fullName: "first" });
    reporter.onTestCaseResult({ module: hung, fullName: "first" });

    vi.advanceTimersByTime(6 * MINUTE_MS);

    expect(lines.at(-1)).toBe("Still running after 6 min: tests/repo/import.test.ts (no test reported)");
    reporter.onTestRunEnd();
  });

  it("reports nothing for a file younger than 5 minutes or one that finished", () => {
    const { reporter, lines } = startReporter();
    const finished = moduleAt("a.test.ts");
    reporter.onTestModuleQueued(finished);
    vi.advanceTimersByTime(2 * MINUTE_MS);
    reporter.onTestModuleEnd(finished);
    reporter.onTestModuleQueued(moduleAt("b.test.ts"));

    vi.advanceTimersByTime(4 * MINUTE_MS);

    expect(lines).toEqual([]);
    reporter.onTestRunEnd();
  });

  it("repeats the report every minute while the file still runs", () => {
    const { reporter, lines } = startReporter();
    reporter.onTestModuleQueued(moduleAt("hang.test.ts"));

    vi.advanceTimersByTime(7 * MINUTE_MS);

    expect(lines).toEqual([
      "Still running after 5 min: hang.test.ts (no test reported)",
      "Still running after 6 min: hang.test.ts (no test reported)",
      "Still running after 7 min: hang.test.ts (no test reported)",
    ]);
    reporter.onTestRunEnd();
  });

  it("stops its timer when the run ends", () => {
    const { reporter, lines } = startReporter();
    reporter.onTestModuleQueued(moduleAt("hang.test.ts"));
    reporter.onTestRunEnd();

    vi.advanceTimersByTime(10 * MINUTE_MS);

    expect(lines).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
