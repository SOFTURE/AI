import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  COMPARE_FILE_LIMIT,
  listChangeFiles,
} from "../../scripts/ci/changed-files.mjs";

// The changed-file listing behind the `changes` job of ci.yml and e2e.yml (scripts/ci/affected.mjs): anything it
// cannot list for certain reaches everything, so a skipped job never hides a red one.

describe("listChangeFiles", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = "";
  });
  const withEvent = (event: object) => {
    dir = mkdtempSync(join(tmpdir(), "codeql-event-"));
    const path = join(dir, "event.json");
    writeFileSync(path, JSON.stringify(event));
    return path;
  };

  it("lists a pull request's files", () => {
    const calls: string[][] = [];
    const listed = listChangeFiles(
      {
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_REPOSITORY: "o/r",
        GITHUB_EVENT_PATH: withEvent({ pull_request: { number: 7 } }),
      },
      (args) => {
        calls.push(args);
        return ["a.ts"];
      },
    );
    expect(listed).toEqual({ kind: "files", files: ["a.ts"] });
    expect(calls[0]).toContain("repos/o/r/pulls/7/files");
  });

  it("lists a master push against the commit before it", () => {
    const calls: string[][] = [];
    const listed = listChangeFiles(
      {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REPOSITORY: "o/r",
        GITHUB_EVENT_PATH: withEvent({ before: "abc", after: "def" }),
      },
      (args) => {
        calls.push(args);
        return ["b.py"];
      },
    );
    expect(listed).toEqual({ kind: "files", files: ["b.py"] });
    expect(calls[0]?.[0]).toBe("repos/o/r/compare/abc...def");
  });

  it("reaches everything for a schedule, a first push, a cut-short list and a failure", () => {
    const never = () => {
      throw new Error("gh failed");
    };
    expect(
      listChangeFiles({ GITHUB_EVENT_NAME: "schedule", GITHUB_EVENT_PATH: withEvent({}) }, never),
    ).toEqual({ kind: "all", reason: "a schedule run" });
    expect(
      listChangeFiles(
        { GITHUB_EVENT_NAME: "push", GITHUB_EVENT_PATH: withEvent({ before: "0000000", after: "def" }) },
        never,
      ).kind,
    ).toBe("all");
    expect(
      listChangeFiles(
        { GITHUB_EVENT_NAME: "push", GITHUB_EVENT_PATH: withEvent({ before: "abc", after: "def" }) },
        () => Array.from({ length: COMPARE_FILE_LIMIT }, (_, index) => `f${index}.md`),
      ),
    ).toEqual({ kind: "all", reason: `${COMPARE_FILE_LIMIT} files` });
    expect(
      listChangeFiles(
        { GITHUB_EVENT_NAME: "push", GITHUB_EVENT_PATH: withEvent({ before: "abc", after: "def" }) },
        never,
      ),
    ).toEqual({ kind: "all", reason: "listing the changed files failed: gh failed" });
  });
});
