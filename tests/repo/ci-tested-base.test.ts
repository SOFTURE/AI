import { describe, expect, it } from "vitest";
import {
  TESTED_COMMIT_STEP,
  findTestedBase,
  isRelevantPath,
  isSameTestedContent,
  readPathFilter,
  readTestedCommit,
} from "../../scripts/ci/tested-base.mjs";

// A push to master tests only what changed since the newest master commit whose ci run succeeded, and reuses a pull
// request's green run when it tested the identical tree on the identical base. A green master run must keep meaning
// "this tree is tested": the release gate (scripts/release/master-gates.mjs) skips its gates on it.

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

function run(
  headSha: string,
  event: string,
  conclusion: string | null,
  status = "completed",
) {
  return {
    headSha,
    event,
    status,
    conclusion,
    url: `https://example.test/${headSha.slice(0, 1)}/${event}`,
  };
}

describe("findTestedBase", () => {
  it("takes the first parent when its run succeeded", () => {
    expect(
      findTestedBase({
        firstParents: [A, B],
        runs: [run(A, "push", "success")],
      }),
    ).toEqual({ kind: "base", sha: A });
  });

  it("walks past a red, running or cancelled predecessor to the newest green one", () => {
    const runs = [
      run(A, "push", "failure"),
      run(B, "push", null, "in_progress"),
      run(B, "push", "cancelled"),
      run(C, "push", "success"),
    ];
    expect(findTestedBase({ firstParents: [A, B, C], runs })).toEqual({
      kind: "base",
      sha: C,
    });
  });

  it("counts a green scheduled or manual run as green", () => {
    expect(
      findTestedBase({
        firstParents: [A],
        runs: [run(A, "schedule", "success")],
      }),
    ).toEqual({ kind: "base", sha: A });
    expect(
      findTestedBase({
        firstParents: [A],
        runs: [run(A, "workflow_dispatch", "success")],
      }),
    ).toEqual({
      kind: "base",
      sha: A,
    });
  });

  it("runs everything after a red full run, even on a commit whose push run succeeded", () => {
    const runs = [
      run(A, "push", "success"),
      run(A, "schedule", "failure"),
      run(B, "push", "success"),
    ];
    const base = findTestedBase({ firstParents: [A, B], runs });
    expect(base.kind).toBe("all");
    expect(base.kind === "all" ? base.reason : "").toContain(A);
  });

  it("runs everything when no first parent in the window has a green run", () => {
    expect(
      findTestedBase({
        firstParents: [A, B],
        runs: [run(A, "push", "failure")],
      }).kind,
    ).toBe("all");
    expect(findTestedBase({ firstParents: [], runs: [] }).kind).toBe("all");
  });
});

describe("isSameTestedContent", () => {
  // Two trees, each a map of folder path to its entries; a blob's SHA stands for its content.
  type Entry = { path: string; type: string; sha: string };
  const TREES: Record<string, Entry[]> = {
    root1: [
      { path: "context", type: "tree", sha: "ctx1" },
      { path: "examples", type: "tree", sha: "ex1" },
      { path: "README.md", type: "blob", sha: "readme1" },
    ],
    root2: [
      { path: "context", type: "tree", sha: "ctx2" },
      { path: "examples", type: "tree", sha: "ex1" },
      { path: "README.md", type: "blob", sha: "readme2" },
    ],
    root3: [
      { path: "context", type: "tree", sha: "ctx1" },
      { path: "examples", type: "tree", sha: "ex2" },
      { path: "README.md", type: "blob", sha: "readme1" },
    ],
    ex1: [{ path: "app.ts", type: "blob", sha: "app1" }],
    ex2: [
      { path: "app.ts", type: "blob", sha: "app1" },
      { path: "notes.md", type: "blob", sha: "notes1" },
    ],
  };
  const reads: string[] = [];
  function readTree(sha: string): Entry[] {
    reads.push(sha);
    const entries = TREES[sha];
    if (entries === undefined) throw new Error(`no tree ${sha}`);
    return entries;
  }
  const ignoreDocs = readPathFilter({
    CI_REUSE_PATHS_IGNORE: "docs/**\ncontext/**\n*.md\n**/README.md\n",
  });

  it("matches only identical trees when the workflow has no path filter, without reading a tree", () => {
    reads.length = 0;
    const all = readPathFilter({});
    expect(all).toEqual({ kind: "all" });
    expect(
      isSameTestedContent({
        filter: all,
        head: "root1",
        base: "p1",
        tested: { tree: "root1", parentTree: "p1" },
        readTree,
      }),
    ).toBe(true);
    expect(
      isSameTestedContent({
        filter: all,
        head: "root2",
        base: "p1",
        tested: { tree: "root1", parentTree: "p1" },
        readTree,
      }),
    ).toBe(false);
    expect(
      isSameTestedContent({
        filter: all,
        head: "root1",
        base: "p2",
        tested: { tree: "root1", parentTree: "p1" },
        readTree,
      }),
    ).toBe(false);
    expect(reads).toEqual([]);
  });

  it("matches trees that differ only in files the workflow ignores, skipping ignored folders", () => {
    reads.length = 0;
    expect(
      isSameTestedContent({
        filter: ignoreDocs,
        head: "root2",
        base: "root1",
        tested: { tree: "root1", parentTree: "root2" },
        readTree,
      }),
    ).toBe(true);
    expect(reads).not.toContain("ctx1");
    expect(reads).not.toContain("ctx2");
  });

  it("refuses a difference in a file the workflow reads, or in its base", () => {
    // `*.md` covers the root only: the example app's Markdown below it is read.
    expect(
      isSameTestedContent({
        filter: ignoreDocs,
        head: "root3",
        base: "root1",
        tested: { tree: "root1", parentTree: "root1" },
        readTree,
      }),
    ).toBe(false);
    const onlyExamplesCode = readPathFilter({
      CI_REUSE_PATHS: "examples/**/*.ts",
    });
    expect(
      isSameTestedContent({
        filter: onlyExamplesCode,
        head: "root3",
        base: "root1",
        tested: { tree: "root1", parentTree: "root1" },
        readTree,
      }),
    ).toBe(true);
    const examples = readPathFilter({ CI_REUSE_PATHS: "examples/**" });
    expect(
      isSameTestedContent({
        filter: examples,
        head: "root3",
        base: "root1",
        tested: { tree: "root1", parentTree: "root1" },
        readTree,
      }),
    ).toBe(false);
    expect(
      isSameTestedContent({
        filter: examples,
        head: "root1",
        base: "root3",
        tested: { tree: "root1", parentTree: "root1" },
        readTree,
      }),
    ).toBe(false);
  });

  it("refuses when a tree cannot be read or the comparison runs over its budget", () => {
    expect(
      isSameTestedContent({
        filter: ignoreDocs,
        head: "missing",
        base: "root1",
        tested: { tree: "root1", parentTree: "root1" },
        readTree,
      }),
    ).toBe(false);
    expect(
      isSameTestedContent({
        filter: ignoreDocs,
        head: "root2",
        base: "root1",
        tested: { tree: "root1", parentTree: "root2" },
        readTree,
        budget: 1,
      }),
    ).toBe(false);
  });
});

describe("readPathFilter and isRelevantPath", () => {
  it("reads a workflow's paths or paths-ignore filter, one pattern a line", () => {
    expect(
      readPathFilter({ CI_REUSE_PATHS: " themes/**\n\npackage-lock.json " }),
    ).toEqual({
      kind: "paths",
      patterns: ["themes/**", "package-lock.json"],
    });
    expect(readPathFilter({ CI_REUSE_PATHS_IGNORE: "docs/**" })).toEqual({
      kind: "ignore",
      patterns: ["docs/**"],
    });
    expect(readPathFilter({ CI_REUSE_PATHS: "" })).toEqual({ kind: "all" });
  });

  it("matches GitHub's filter patterns: * stays within a folder, ** crosses folders", () => {
    const filter = readPathFilter({
      CI_REUSE_PATHS_IGNORE: "docs/**\n*.md\n**/README.md\nLICENSE",
    });
    expect(isRelevantPath(filter, "docs/a/b.ts")).toBe(false);
    expect(isRelevantPath(filter, "AGENTS.md")).toBe(false);
    expect(isRelevantPath(filter, "examples/next-app/README.md")).toBe(false);
    expect(isRelevantPath(filter, "README.md")).toBe(false);
    expect(isRelevantPath(filter, "LICENSE")).toBe(false);
    expect(isRelevantPath(filter, "examples/next-app/content/post.md")).toBe(
      true,
    );
    expect(isRelevantPath(filter, "docsx/a.ts")).toBe(true);
    const themes = readPathFilter({
      CI_REUSE_PATHS:
        "themes/**\npackage-lock.json\n.github/workflows/themes.yml",
    });
    expect(isRelevantPath(themes, "themes/theme-notion/src/a.tsx")).toBe(true);
    expect(isRelevantPath(themes, "package-lock.json")).toBe(true);
    expect(isRelevantPath(themes, "examples/next-app/package-lock.json")).toBe(
      false,
    );
    expect(isRelevantPath(themes, ".github/workflows/themes.yml")).toBe(true);
    expect(isRelevantPath(themes, ".github/workflows/ci.yml")).toBe(false);
  });
});

describe("readTestedCommit", () => {
  it("reads the merge commit a pull request run named in its step", () => {
    const jobs = [
      { name: "static", steps: [{ name: "Run npm ci" }] },
      {
        name: "changed areas",
        steps: [{ name: `${TESTED_COMMIT_STEP} ${C}` }],
      },
    ];
    expect(readTestedCommit(jobs)).toBe(C);
  });

  it("answers null for a run without the step or with a malformed one", () => {
    expect(
      readTestedCommit([
        { name: "changed areas", steps: [{ name: "Run actions/checkout" }] },
      ]),
    ).toBeNull();
    expect(
      readTestedCommit([
        {
          name: "changed areas",
          steps: [{ name: `${TESTED_COMMIT_STEP} abc` }],
        },
      ]),
    ).toBeNull();
    expect(readTestedCommit([])).toBeNull();
  });
});
