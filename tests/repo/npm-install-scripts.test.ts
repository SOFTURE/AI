import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { REPO_ROOT } from "./repo-files.js";

// A job whose token can write runs no install script (issue #2041): an `npm install` without a lockfile resolves a
// fresh dependency tree, and an install script anywhere in it could change what the job's later steps run with that
// token. In every workflow, each `npm install` (`npm i`, `npm add`) of a job that grants any write permission, its
// own or the workflow's, carries `--ignore-scripts`. `npm ci` installs the lockfile's tree and is not checked here.

const WORKFLOWS_DIR = join(REPO_ROOT, ".github/workflows");

type Permissions = string | Record<string, string> | undefined;

interface Job {
  permissions?: Permissions;
  steps?: { run?: string }[];
}

interface Workflow {
  permissions?: Permissions;
  jobs?: Record<string, Job>;
}

/** Whether a permissions block grants any write: `write-all` or one scope set to `write`. */
function isWritePermission(permissions: Permissions): boolean {
  if (permissions === undefined) return false;
  if (typeof permissions === "string") return permissions === "write-all";
  return Object.values(permissions).includes("write");
}

/** The `npm install` commands of a script that run without `--ignore-scripts`, continued lines joined. */
function findScriptedNpmInstalls(script: string): string[] {
  const joined = script.replace(/\\\r?\n/gu, " ");
  const found: string[] = [];
  for (const line of joined.split(/\r?\n/u)) {
    for (const command of line.split(/&&|\|\||;|\|/u)) {
      const words = command.trim().split(/\s+/u);
      const npm = words.indexOf("npm");
      if (npm === -1 || !["install", "i", "add"].includes(words[npm + 1] ?? "")) continue;
      if (!words.includes("--ignore-scripts")) found.push(command.trim());
    }
  }
  return found;
}

function readWorkflow(name: string): Workflow {
  return parse(readFileSync(join(WORKFLOWS_DIR, name), "utf8")) as Workflow;
}

describe("findScriptedNpmInstalls", () => {
  it("finds npm install, i and add without --ignore-scripts", () => {
    expect(findScriptedNpmInstalls('npm install --save-exact "a@1"\nnpm i -g npm@11\ncd x && npm add b')).toEqual([
      'npm install --save-exact "a@1"',
      "npm i -g npm@11",
      "npm add b",
    ]);
  });

  it("passes installs with --ignore-scripts, also on a continued line, and ignores npm ci and npx", () => {
    const script = 'npm install --no-audit \\\n  --ignore-scripts "a@1"\nnpm ci\nnpx --yes x\nnpm run build';
    expect(findScriptedNpmInstalls(script)).toEqual([]);
  });

  it("returns nothing for an empty script", () => {
    expect(findScriptedNpmInstalls("")).toEqual([]);
  });
});

describe("isWritePermission", () => {
  it("is true for write-all and for any scope set to write", () => {
    expect(isWritePermission("write-all")).toBe(true);
    expect(isWritePermission({ contents: "read", "id-token": "write" })).toBe(true);
  });

  it("is false for read-all, read scopes and no block", () => {
    expect(isWritePermission("read-all")).toBe(false);
    expect(isWritePermission({ contents: "read", actions: "read" })).toBe(false);
    expect(isWritePermission(undefined)).toBe(false);
  });
});

describe("npm install in jobs whose token can write (issue #2041)", () => {
  const workflows = readdirSync(WORKFLOWS_DIR)
    .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
    .map((name) => ({ name, workflow: readWorkflow(name) }));

  it("reads the ci-usage and release workflows", () => {
    expect(workflows.map(({ name }) => name)).toEqual(expect.arrayContaining(["ci-usage.yml", "release.yml"]));
  });

  it("runs every such npm install with --ignore-scripts", () => {
    const findings = workflows.flatMap(({ name, workflow }) =>
      Object.entries(workflow.jobs ?? {})
        .filter(([, job]) => isWritePermission(job.permissions ?? workflow.permissions))
        .flatMap(([id, job]) =>
          (job.steps ?? []).flatMap((step) => findScriptedNpmInstalls(step.run ?? "").map((command) => `${name} ${id}: ${command}`)),
        ),
    );
    expect(findings).toEqual([]);
  });
});
