import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  LOCKFILE,
  SHARED_PATHS,
  ROOT_TEST_PATH,
  findRuntimeWorkspaces,
  getAffectedAreas,
  getAreas,
  getTestScope,
} from "../../scripts/ci/affected.mjs";
import { findWorkspaces } from "../../scripts/build-workspaces.mjs";
import type { LockfileReach } from "../../scripts/ci/lockfile-changes.mjs";
import { TESTED_COMMIT_STEP } from "../../scripts/ci/tested-base.mjs";
import { REPO_ROOT } from "./repo-files.js";

// The slow jobs of ci.yml and e2e.yml run only for the areas a change reaches. A skipped area must never hide a red
// one, so anything shared, unknown or cut short runs every area.

const AREAS = getAreas(REPO_ROOT);
const PACKAGES = findRuntimeWorkspaces(REPO_ROOT);

function getAffected(files: string[]): Record<string, boolean> {
  return getAffectedAreas({
    changed: { kind: "files", files },
    areas: AREAS,
    packages: PACKAGES,
  });
}

function getReached(files: string[]): string[] {
  return Object.entries(getAffected(files))
    .filter(([, value]) => value)
    .map(([name]) => name)
    .sort();
}

describe("getAffectedAreas", () => {
  it("reaches only marketing-kit for a marketing-kit change", () => {
    expect(getReached(["tools/marketing-kit/src/footage/compose.ts"])).toEqual([
      "marketing-kit",
    ]);
  });

  it("reaches only the backup area for a backup change", () => {
    expect(getReached(["modules/backup/src/offsite/upload.ts"])).toEqual(["backup"]);
  });

  it("reaches only the host area for a host change", () => {
    expect(getReached(["tools/host/playbooks/app.yml"])).toEqual(["host"]);
  });

  it("reaches the example app and the deploy init image for a package the example app installs", () => {
    expect(getReached(["modules/auth/src/index.ts"])).toEqual([
      "deploy",
      "example-app",
    ]);
  });

  it("reaches through workspace dependencies: core is under the example app, deploy, host and backup", () => {
    expect(getReached(["foundation/core/src/index.ts"])).toEqual([
      "backup",
      "deploy",
      "example-app",
      "host",
    ]);
  });

  it("reaches the deploy, host and backup areas, not the example app's tests, for a deploy CLI change", () => {
    expect(getReached(["tools/deploy/src/cli/run.ts"])).toEqual([
      "backup",
      "deploy",
      "host",
    ]);
  });

  it("reaches the example app and the deploy init image for a change in examples/", () => {
    expect(getReached(["examples/next-app/app/page.tsx"])).toEqual([
      "deploy",
      "example-app",
    ]);
  });

  it("reaches nothing for docs, context and an unrelated package", () => {
    expect(
      getReached([
        "docs/02-module-standard.md",
        "context/archive/README.md",
        "modules/llm/src/index.ts",
      ]),
    ).toEqual([]);
    expect(getReached([])).toEqual([]);
  });

  it.each([
    "package.json",
    "tsconfig.base.json",
    "scripts/ci/affected.mjs",
    ".github/workflows/e2e.yml",
  ])("reaches every area for the shared file %s", (file) => {
    expect(getReached([file])).toEqual(AREAS.map((area) => area.name).sort());
  });

  it("reaches only the packages a lockfile change names, and every area when its reach is unknown or total", () => {
    const lockfileOf = (lockfile: LockfileReach): string[] =>
      Object.entries(
        getAffectedAreas({
          changed: { kind: "files", files: [LOCKFILE], lockfile },
          areas: AREAS,
          packages: PACKAGES,
        }),
      )
        .filter(([, value]) => value)
        .map(([name]) => name)
        .sort();
    expect(
      lockfileOf({ kind: "packages", names: ["@softure-ai/marketing-kit"] }),
    ).toEqual(["marketing-kit"]);
    expect(
      lockfileOf({ kind: "packages", names: ["@softure-ai/speech"] }),
    ).toEqual([]);
    expect(
      lockfileOf({ kind: "packages", names: ["@softure-ai/core"] }),
    ).toEqual(["backup", "deploy", "example-app", "host"]);
    expect(
      lockfileOf({ kind: "all", reason: "vitest is a repository tool" }),
    ).toEqual(AREAS.map((area) => area.name).sort());
    expect(getReached([LOCKFILE])).toEqual(
      AREAS.map((area) => area.name).sort(),
    );
  });

  it("reaches every area when the files are unknown", () => {
    const affected = getAffectedAreas({
      changed: { kind: "all", reason: "a schedule run" },
      areas: AREAS,
      packages: PACKAGES,
    });
    expect(Object.values(affected)).toEqual(AREAS.map(() => true));
  });

  it("ignores development dependencies: a package that only tests with marketing-kit is not reached by it", () => {
    const deploy = PACKAGES.find((pkg) => pkg.name === "@softure-ai/deploy");
    expect(deploy?.dependencyNames).not.toContain("@softure-ai/marketing-kit");
  });
});

interface Job {
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  steps?: {
    id?: string;
    name?: string;
    if?: string;
    run?: string;
    env?: Record<string, string>;
  }[];
}

describe.each([
  [
    "ci.yml",
    ["render", "footage-image", "host-ansible"],
    ["static"],
  ],
  ["e2e.yml", ["e2e", "images", "backup-integration"], []],
])("%s", (name, gated, gates) => {
  const jobs = (
    parse(readFileSync(join(REPO_ROOT, ".github/workflows", name), "utf8")) as {
      jobs: Record<string, Job>;
    }
  ).jobs;
  const changes = jobs.changes;
  const names = AREAS.map((area) => area.name);

  it("lists the changed areas with the script, one output per area it gates on", () => {
    expect(
      changes?.steps?.some(
        (step) => step.run === "node scripts/ci/affected.mjs",
      ),
    ).toBe(true);
    for (const [output, value] of Object.entries(changes?.outputs ?? {})) {
      expect([...names, "test-paths", "reused"]).toContain(output);
      expect(value).toBe(`\${{ steps.areas.outputs.${output} }}`);
    }
  });

  it.each(gated)("runs %s only when its area is reached", (id) => {
    const job = jobs[id];
    expect(job?.needs).toBe("changes");
    const area = /^needs\.changes\.outputs\.([a-z-]+) == 'true'$/.exec(
      job?.if ?? "",
    )?.[1];
    expect(Object.keys(changes?.outputs ?? {})).toContain(area);
  });

  // A gate is skipped only on a master push whose tree its pull request's green run already tested.
  it.each(gates)(
    "runs the gate %s unless the tree was already tested",
    (id) => {
      expect(jobs[id]?.needs).toBe("changes");
      expect(jobs[id]?.if).toBe("needs.changes.outputs.reused != 'true'");
    },
  );

  it.runIf(name === "ci.yml")(
    "runs the tests for the packages a change reaches, unless the tree was already tested",
    () => {
      const test = jobs.test;
      expect(test?.needs).toBe("changes");
      expect(test?.if).toBe("needs.changes.outputs.reused != 'true'");
      expect(changes?.outputs?.["test-paths"]).toBe(
        "${{ steps.areas.outputs.test-paths }}",
      );
      expect(changes?.outputs?.reused).toBe(
        "${{ steps.areas.outputs.reused }}",
      );
      expect(
        test?.steps?.find((step) => step.env?.TEST_PATHS !== undefined)?.env
          ?.TEST_PATHS,
      ).toBe("${{ needs.changes.outputs.test-paths }}");
    },
  );

  // A push to master reuses its pull request's green run of this workflow (scripts/ci/tested-base.mjs): the run names
  // its own workflow and records the merge commit a pull request run tests.
  it("names the workflow whose master runs count as tested and records the tested merge commit", () => {
    const areas = changes?.steps ?? [];
    const step = areas.find((candidate) => candidate.id === "areas");
    expect(step?.env?.CI_REUSE_WORKFLOW).toBe(name);
    expect(areas.map((candidate) => candidate.name)).toContain(
      `${TESTED_COMMIT_STEP} \${{ github.sha }}`,
    );
  });

  it("counts the workflow itself as shared", () => {
    expect(SHARED_PATHS).toContain(`.github/workflows/${name}`);
  });
});

// The container recipe and the deploy init image share one e2e job gated on `deploy`; the recipe runs only when the
// example app is reached. That holds only while every change reaching the example app also reaches `deploy`.
describe("e2e.yml → images", () => {
  const jobs = (
    parse(readFileSync(join(REPO_ROOT, ".github/workflows/e2e.yml"), "utf8")) as {
      jobs: Record<string, Job>;
    }
  ).jobs;
  const steps = jobs.images?.steps ?? [];

  it("reaches deploy whenever it reaches the example app", () => {
    const example = AREAS.find((area) => area.name === "example-app");
    const deploy = AREAS.find((area) => area.name === "deploy");
    expect(example).toBeDefined();
    for (const name of example?.packages ?? []) expect(deploy?.packages).toContain(name);
    for (const path of example?.paths ?? []) expect(deploy?.paths).toContain(path);
  });

  it("builds the deploy init image, then the container recipe when the example app is reached, even after a red init", () => {
    const runs = steps.map((step) => step.run);
    expect(runs).toContain("npm run e2e:deploy-init");
    expect(runs.indexOf("npm run e2e:container")).toBeGreaterThan(runs.indexOf("npm run e2e:deploy-init"));
    const recipe = steps.find((step) => step.run === "npm run e2e:container");
    expect(recipe?.if).toBe("${{ !cancelled() && needs.changes.outputs.example-app == 'true' }}");
  });

  it("leaves no separate container or deploy-init job", () => {
    expect(jobs.container).toBeUndefined();
    expect(jobs["deploy-init"]).toBeUndefined();
  });
});

describe("getTestScope", () => {
  const WORKSPACES = findWorkspaces(REPO_ROOT);

  function getScope(
    files: string[],
    lockfile?: LockfileReach,
  ): ReturnType<typeof getTestScope> {
    return getTestScope({
      changed: {
        kind: "files",
        files,
        ...(lockfile === undefined ? {} : { lockfile }),
      },
      packages: WORKSPACES,
    });
  }

  it("tests a changed package and the packages that depend on it, with the repository tests", () => {
    const scope = getScope(["modules/billing/src/stripe.ts"]);
    expect(scope.kind).toBe("paths");
    const paths = scope.kind === "paths" ? scope.paths : [];
    expect(paths[0]).toBe(ROOT_TEST_PATH);
    expect(paths).toContain("modules/billing/");
    expect(paths).not.toContain("modules/llm/");
    expect(paths).not.toContain("tools/marketing-kit/");
    for (const pkg of WORKSPACES) {
      if (pkg.dependencyNames.includes("@softure-ai/billing"))
        expect(paths).toContain(`${pkg.dir}/`);
    }
  });

  it("tests only the repository tests for a change outside every package", () => {
    expect(
      getScope([
        "docs/02-module-standard.md",
        "examples/next-app/app/page.tsx",
      ]),
    ).toEqual({
      kind: "paths",
      paths: [ROOT_TEST_PATH],
    });
  });

  it("tests a release's version bump in the bumped package and its dependents only", () => {
    const scope = getScope(
      [
        "tools/marketing-kit/package.json",
        "tools/marketing-kit/CHANGELOG.md",
        LOCKFILE,
      ],
      {
        kind: "packages",
        names: ["@softure-ai/marketing-kit"],
      },
    );
    const paths = scope.kind === "paths" ? scope.paths : [];
    expect(paths).toContain("tools/marketing-kit/");
    // deploy tests its film commands with marketing-kit (a development dependency).
    expect(paths).toContain("tools/deploy/");
    expect(paths).not.toContain("modules/billing/");
    expect(paths).not.toContain("foundation/core/");
  });

  it("runs the whole suite for a shared root file, a lockfile change of unknown reach, or a run without a file list", () => {
    expect(getScope(["vitest.config.mts"]).kind).toBe("all");
    expect(getScope([LOCKFILE]).kind).toBe("all");
    expect(
      getScope([LOCKFILE], {
        kind: "all",
        reason: "vitest is a repository tool",
      }).kind,
    ).toBe("all");
    expect(
      getTestScope({
        changed: { kind: "all", reason: "a push run" },
        packages: WORKSPACES,
      }).kind,
    ).toBe("all");
  });
});
