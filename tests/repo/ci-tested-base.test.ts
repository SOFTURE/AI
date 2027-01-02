import { describe, expect, it } from "vitest";
import {
  TESTED_COMMIT_STEP,
  findTestedBase,
  isSameTestedTree,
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

describe("isSameTestedTree", () => {
  const head = { tree: "t1", firstParent: A };

  it("matches a tested merge commit with the same tree on the same green base", () => {
    expect(
      isSameTestedTree({
        head,
        base: A,
        tested: [{ tree: "t1", firstParent: A }],
      }),
    ).toBe(true);
  });

  it("refuses another tree, another base, or a base that is not the green one", () => {
    expect(
      isSameTestedTree({
        head,
        base: A,
        tested: [{ tree: "t2", firstParent: A }],
      }),
    ).toBe(false);
    expect(
      isSameTestedTree({
        head,
        base: A,
        tested: [{ tree: "t1", firstParent: B }],
      }),
    ).toBe(false);
    expect(
      isSameTestedTree({
        head,
        base: B,
        tested: [{ tree: "t1", firstParent: A }],
      }),
    ).toBe(false);
    expect(isSameTestedTree({ head, base: A, tested: [] })).toBe(false);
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
