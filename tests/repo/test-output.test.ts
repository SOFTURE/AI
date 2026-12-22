import { describe, expect, it } from "vitest";

import { listRepoFiles } from "./repo-files.js";

// A test run's output (Playwright's default `test-results/` folder and the `<spec>-snapshots/` folders it writes when
// a config sets no snapshot path) never belongs in the repository: visual baselines live in a folder their config names.
const TEST_OUTPUT = /(^|\/)(test-results|[^/]+\.spec\.[cm]?[jt]sx?-snapshots)\//;

describe("test-runner output", () => {
  it("is not tracked anywhere in the repository", () => {
    const outputPaths = listRepoFiles().filter((path) => TEST_OUTPUT.test(path));

    expect(outputPaths).toEqual([]);
  });
});
