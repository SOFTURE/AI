import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  COMPARE_FILE_LIMIT,
  listChangeFiles,
} from "../../scripts/ci/changed-files.mjs";
import {
  CODEQL_LANGUAGES,
  getCodeqlLanguages,
} from "../../scripts/ci/codeql-languages.mjs";
import { REPO_ROOT } from "./repo-files.js";

// CodeQL in advanced setup (roadmap ci-usage, CU-3): each pull request and master push analyses only the languages
// whose files it changes, a weekly run and a manual run analyse all of them, and nothing runs before the owner has
// switched default setup off (the variable CODEQL_ADVANCED_SETUP), since GitHub refuses advanced uploads while
// default setup is on.

const ALL = [...CODEQL_LANGUAGES];

describe("getCodeqlLanguages", () => {
  const files = (list: string[]) => ({ kind: "files" as const, files: list });

  it("analyses every language when the run reaches everything", () => {
    expect(getCodeqlLanguages({ kind: "all", reason: "a schedule run" })).toEqual(ALL);
  });

  it("analyses nothing for a change of context, docs, Markdown, manifests and the lockfile", () => {
    expect(
      getCodeqlLanguages(
        files([
          "context/changes/x/plan.md",
          "docs/guide.md",
          "tools/deploy/README.md",
          "tools/deploy/CHANGELOG.md",
          "tools/deploy/package.json",
          "package-lock.json",
        ]),
      ),
    ).toEqual([]);
  });

  it("analyses JavaScript/TypeScript for every JS/TS source extension", () => {
    for (const file of ["a.js", "a.mjs", "a.cjs", "a.jsx", "a.ts", "a.mts", "a.cts", "a.tsx", "a.vue", "a.html", "a.htm"]) {
      expect(getCodeqlLanguages(files([`packages/core/src/${file}`]))).toEqual(["javascript-typescript"]);
    }
  });

  it("does not analyse JavaScript/TypeScript for sources under context/ or docs/", () => {
    expect(getCodeqlLanguages(files(["docs/snippet.ts", "context/archive/x/probe.mjs"]))).toEqual([]);
  });

  it("analyses Python for a .py file", () => {
    expect(getCodeqlLanguages(files(["tools/marketing-kit/scripts/grade.py"]))).toEqual(["python"]);
  });

  it("analyses Actions for workflows, composite actions and any action.yml", () => {
    expect(getCodeqlLanguages(files([".github/workflows/ci.yml"]))).toEqual(["actions"]);
    expect(getCodeqlLanguages(files([".github/actions/deploy/action.yml"]))).toEqual(["actions"]);
    expect(getCodeqlLanguages(files(["tools/backup/action.yaml"]))).toEqual(["actions"]);
  });

  it("lists each language once, in a fixed order", () => {
    expect(
      getCodeqlLanguages(files(["a.py", ".github/workflows/x.yml", "src/a.ts", "src/b.ts", "b.py"])),
    ).toEqual(["actions", "javascript-typescript", "python"]);
  });

  it("analyses every language when the CodeQL workflow or its scripts change", () => {
    for (const file of [
      ".github/workflows/codeql.yml",
      "scripts/ci/codeql-languages.mjs",
      "scripts/ci/changed-files.mjs",
    ]) {
      expect(getCodeqlLanguages(files([file]))).toEqual(ALL);
    }
  });
});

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

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}

interface Job {
  if?: string;
  needs?: string;
  "runs-on"?: string;
  "timeout-minutes"?: number;
  permissions?: Record<string, string>;
  strategy?: { matrix?: Record<string, unknown>; "fail-fast"?: boolean };
  steps?: Step[];
}

interface Workflow {
  name: string;
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  concurrency?: { group?: string; "cancel-in-progress"?: unknown };
  jobs: Record<string, Job>;
}

describe("codeql.yml", () => {
  const text = readFileSync(join(REPO_ROOT, ".github/workflows/codeql.yml"), "utf8");
  const workflow = parse(text) as Workflow;
  const { changes, analyze } = workflow.jobs;

  it("runs on pull requests, master pushes, weekly and on demand", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["pull_request", "push", "schedule", "workflow_dispatch"]);
    expect(workflow.on.push).toEqual({ branches: ["master"] });
    expect(workflow.on.schedule).toEqual([{ cron: "23 4 * * 1" }]);
  });

  it("runs nothing until the owner turns advanced setup on", () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual(["analyze", "changes"]);
    expect(changes?.if).toBe("vars.CODEQL_ADVANCED_SETUP == 'true'");
    expect(analyze?.if).toContain("vars.CODEQL_ADVANCED_SETUP == 'true'");
  });

  it("analyses only the languages the changes job lists, and nothing when it lists none", () => {
    expect(analyze?.needs).toBe("changes");
    expect(analyze?.if).toContain("needs.changes.outputs.languages != '[]'");
    expect(analyze?.strategy?.matrix?.language).toBe("${{ fromJSON(needs.changes.outputs.languages) }}");
    expect(analyze?.strategy?.["fail-fast"]).toBe(false);
    expect(changes?.steps?.some((step) => step.run === "node scripts/ci/codeql-languages.mjs")).toBe(true);
  });

  it("uploads each language under the category default setup used", () => {
    const init = analyze?.steps?.find((step) => step.uses?.startsWith("github/codeql-action/init@"));
    const upload = analyze?.steps?.find((step) => step.uses?.startsWith("github/codeql-action/analyze@"));
    expect(init?.with).toEqual({ languages: "${{ matrix.language }}", "build-mode": "none" });
    expect(upload?.with).toEqual({ category: "/language:${{ matrix.language }}" });
  });

  it("grants write to code scanning only to the analysing job", () => {
    expect(workflow.permissions).toEqual({});
    expect(changes?.permissions).toEqual({ contents: "read", "pull-requests": "read" });
    expect(analyze?.permissions).toEqual({ contents: "read", "security-events": "write" });
  });

  it("cancels a superseded pull request run and keeps one run per master commit", () => {
    expect(workflow.concurrency?.group).toContain("github.event.pull_request.number || github.sha");
    expect(workflow.concurrency?.["cancel-in-progress"]).toBe("${{ github.event_name == 'pull_request' }}");
  });

  it("gives every job a timeout and the changes job the smallest runner", () => {
    expect(changes?.["runs-on"]).toBe("ubuntu-slim");
    for (const job of Object.values(workflow.jobs)) expect(job["timeout-minutes"]).toBeGreaterThan(0);
  });

  it("interpolates nothing into a shell script", () => {
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps ?? []) expect(step.run ?? "").not.toContain("${{");
    }
  });
});
