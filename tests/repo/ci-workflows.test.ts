import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findUnpinnedNpx } from "@softure-ai/deploy/testing";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  FIRST_PARENT_WINDOW,
  TESTED_COMMIT_STEP,
} from "../../scripts/ci/tested-base.mjs";
import { REPO_ROOT } from "./repo-files.js";

// How the workflows spend runner minutes. A branch pushed with a pull request open must not run the same suite
// twice (push and pull request have different refs, so `concurrency` cannot fold them), a superseded run is
// cancelled, and a reusable workflow that hangs fails within minutes instead of holding a runner for six hours.

const WORKFLOWS_DIR = join(REPO_ROOT, ".github/workflows");

interface Step {
  name?: string;
  if?: string;
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
  env?: Record<string, string>;
  "timeout-minutes"?: number;
}

interface Job {
  "timeout-minutes"?: number;
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  steps?: (Step & { id?: string })[];
}

interface Workflow {
  on: Record<string, { branches?: string[]; "paths-ignore"?: string[]; paths?: string[] } | null>;
  concurrency?: { group?: string; "cancel-in-progress"?: boolean };
  jobs: Record<string, Job>;
}

function readWorkflow(name: string): Workflow {
  return parse(readFileSync(join(WORKFLOWS_DIR, name), "utf8")) as Workflow;
}

const REUSABLE = readdirSync(WORKFLOWS_DIR).filter((name) => {
  const workflow = readWorkflow(name);
  return Object.keys(workflow.on).length === 1 && "workflow_call" in workflow.on;
});

describe.each(["ci.yml", "e2e.yml"])("%s", (name) => {
  const workflow = readWorkflow(name);

  it("runs on pull requests, on master and on demand, not on every pushed branch", () => {
    const triggers = ["pull_request", "push", "workflow_dispatch"];
    // ci.yml also runs everything once a day on master: a push there tests only what changed since a green run.
    if (name === "ci.yml") triggers.push("schedule");
    expect(Object.keys(workflow.on).sort()).toEqual(triggers.sort());
    expect(workflow.on.push?.branches).toEqual(["master"]);
  });

  it("folds runs of one pull request together and cancels the superseded one", () => {
    expect(workflow.concurrency?.group).toContain("github.event.pull_request.number || github.ref");
    expect(workflow.concurrency?.["cancel-in-progress"]).toBe(true);
  });

  // A test shard once hung for 49 minutes on master (issue #1791); without a limit a hang holds a runner for six
  // hours. Each limit is about twice the job's longest successful run.
  it("gives every job a timeout", () => {
    for (const [id, job] of Object.entries(workflow.jobs)) {
      expect(job["timeout-minutes"], `${name} → ${id}`).toBeGreaterThan(0);
    }
  });
});

// A push to master reuses a pull request's result only on top of a master commit whose run of the same workflow
// succeeded (scripts/ci/tested-base.mjs), and a tag release skips its gates only when its commit passed ci
// (scripts/release/master-gates.mjs). One shared master group let the next merge cancel that run.
describe.each([
  ["ci.yml", "ci"],
  ["e2e.yml", "e2e"],
  ["themes.yml", "themes"],
])("%s on master", (name, prefix) => {
  const workflow = readWorkflow(name);
  const changes = workflow.jobs.changes;
  const areas = changes?.steps?.find((step) => step.id === "areas");

  it("gives every push to master a group of its own, so no master run is cancelled", () => {
    expect(workflow.concurrency?.group).toBe(
      `\${{ github.event_name == 'push' && format('${prefix}-master-{0}', github.sha) || ` +
        `format('${prefix}-{0}', github.event.pull_request.number || github.ref) }}`,
    );
  });

  it("reads its own runs and the first parents of the whole look-back window", () => {
    expect(areas?.run).toBe("node scripts/ci/affected.mjs");
    expect(areas?.env?.CI_REUSE_WORKFLOW).toBe(name);
    const checkout = changes?.steps?.[0];
    expect(checkout?.uses).toMatch(/^actions\/checkout@/);
    expect(checkout?.with?.["fetch-depth"]).toBe(FIRST_PARENT_WINDOW + 1);
  });

  // Only the files the workflow reads are compared, so its filter and the compared list must be the same list.
  it("compares only the files its push filter lets it read", () => {
    const push = workflow.on.push;
    const lines = (value: string | undefined) => value?.split("\n").filter((line) => line !== "");
    expect(lines(areas?.env?.CI_REUSE_PATHS)).toEqual(push?.paths);
    expect(lines(areas?.env?.CI_REUSE_PATHS_IGNORE)).toEqual(push?.["paths-ignore"]);
  });
});

describe("themes.yml", () => {
  const workflow = readWorkflow("themes.yml");

  it("looks for a reuse on master pushes only, so a pull request runs no extra job", () => {
    expect(workflow.jobs.changes?.if).toBe("github.event_name == 'push'");
    expect(workflow.jobs.changes?.outputs?.reused).toBe("${{ steps.areas.outputs.reused }}");
  });

  it.each(["visual", "coverage"])("runs %s unless the pull request's run tested the same files", (id) => {
    const job = workflow.jobs[id];
    expect(job?.needs).toBe("changes");
    expect(job?.if).toBe("${{ !cancelled() && needs.changes.outputs.reused != 'true' }}");
  });

  it("records the merge commit a pull request run tests", () => {
    expect(workflow.jobs.visual?.steps?.map((step) => step.name)).toContain(
      `${TESTED_COMMIT_STEP} \${{ github.sha }}`,
    );
  });
});

describe("ci.yml", () => {

  // A push to master tests what changed since its tested base; once a day everything runs, so a failure no reached
  // scope would show (the clock, the registry) still turns master red (scripts/ci/tested-base.mjs).
  it("runs everything on master once a day", () => {
    const schedule = readWorkflow("ci.yml").on.schedule as unknown as { cron: string }[];
    expect(schedule).toHaveLength(1);
    expect(schedule[0]?.cron).toMatch(/^\d+ \d+ \* \* \*$/);
  });

  it("has no paths filter: its repository tests guard the Markdown too", () => {
    const workflow = readWorkflow("ci.yml");
    for (const trigger of Object.values(workflow.on)) {
      expect(trigger?.["paths-ignore"]).toBeUndefined();
      expect(trigger?.paths).toBeUndefined();
    }
  });

  // apt fetched ffmpeg from the runner's Ubuntu mirror, which at times served it at a few KB/s and held the render
  // job until its timeout (#672).
  it("installs ffmpeg for the render job from pinned, checksummed builds, not apt, within its own timeout", () => {
    const render = readWorkflow("ci.yml").jobs.render;
    const install = render?.steps?.find((step) => step.name === "Install ffmpeg");
    expect(install?.run).toBeDefined();
    expect(install?.run).not.toMatch(/apt(-get)?\b/);
    expect(install?.run).toContain("sha256sum -c");
    expect(install?.run).toContain("$GITHUB_PATH");
    expect(install?.env?.FFMPEG_RELEASE).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\/[^/]+$/);
    expect(install?.env?.FFMPEG_RELEASE).not.toMatch(/\/latest$/);
    expect(install?.env?.FFMPEG_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(install?.env?.FFPROBE_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(install?.["timeout-minutes"]).toBeLessThan(render?.["timeout-minutes"] ?? 0);
  });

  // The README's container recipe for a footage worker is the file CI builds and renders in, so a copied recipe works.
  it("renders the footage films in the worker image built from the README's recipe, the build within its own timeout", () => {
    const job = readWorkflow("ci.yml").jobs["footage-image"];
    const build = job?.steps?.find((step) => step.name === "Build the footage worker image");
    expect(build?.run).toContain("-f tools/marketing-kit/docker/footage-worker.Dockerfile");
    expect(build?.["timeout-minutes"]).toBeLessThan(job?.["timeout-minutes"] ?? 0);
    expect(job?.steps?.find((step) => step.name === "Render the fixture footage film in the image")?.run).toContain('-t "the fixture footage film"');
    expect(readFileSync(join(REPO_ROOT, "tools/marketing-kit/README.md"), "utf8")).toContain("docker/footage-worker.Dockerfile");
  });
});

// Each job bills at least a whole minute, so the quick gates share the runner of the static job (change
// ci-fold-small-jobs). A failing gate must not hide the next one: every gate after the install runs past a red one.
describe("ci.yml → static", () => {
  const job = readWorkflow("ci.yml").jobs.static;
  const steps = job?.steps ?? [];
  const GATES = ["npm run typecheck", "npm run lint", "npm run build"];

  it("runs actionlint, typecheck, lint with the language gate and the build on one runner", () => {
    const runs = steps.map((step) => step.run ?? "");
    for (const gate of GATES) expect(runs).toContain(gate);
    expect(runs.some((run) => run.includes('"$RUNNER_TEMP/actionlint" -color'))).toBe(true);
    expect(runs.indexOf("npm run build")).toBeGreaterThan(runs.indexOf("npm run lint"));
    expect(readWorkflow("ci.yml").jobs.workflows).toBeUndefined();
    expect(readWorkflow("ci.yml").jobs.build).toBeUndefined();
  });

  it.each(GATES)("runs %s even when an earlier gate failed", (gate) => {
    const step = steps.find((candidate) => candidate.run === gate);
    expect(step?.if).toBe("${{ !cancelled() && steps.install.outcome == 'success' }}");
  });

  it("lints the workflows once actionlint is installed", () => {
    const lint = steps.find((step) => step.name === "Lint the workflows");
    expect(lint?.if).toBe("${{ !cancelled() && steps.actionlint.outcome == 'success' }}");
  });
});

// With no macOS runner free the job waited about 15 minutes and was cancelled, which turned unrelated pull requests
// red, so the shell script tests on macOS run in a workflow of their own, only when what they test changes.
describe("macos.yml", () => {
  const workflow = readWorkflow("macos.yml");
  const command = workflow.jobs.macos?.steps?.find((step) => step.run?.includes("npx vitest run"))?.run ?? "";
  const targets = /npx vitest run (.+)/.exec(command)?.[1]?.trim().split(/\s+/) ?? [];
  const paths = workflow.on.pull_request?.paths ?? [];

  function isCovered(path: string): boolean {
    return paths.some((pattern) =>
      pattern.endsWith("/**") ? path === pattern.slice(0, -3) || path.startsWith(pattern.slice(0, -2)) : path === pattern,
    );
  }

  it("is the only workflow with a macOS job; ci.yml runs none", () => {
    expect(JSON.stringify(readWorkflow("ci.yml").jobs)).not.toContain("macos");
    expect(workflow.jobs.macos?.["timeout-minutes"]).toBeGreaterThan(0);
  });

  it("runs on pull requests and master with the same paths filter, on demand and on a schedule", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["pull_request", "push", "schedule", "workflow_dispatch"]);
    expect(workflow.on.push?.branches).toEqual(["master"]);
    expect(workflow.on.push?.paths).toEqual(paths);
  });

  it("filters on every path its tests run and on the workflows and actions they read", () => {
    expect(targets).toEqual(["tools/deploy/tests", "tests/repo/deploy-workflows.test.ts", "tests/repo/deploy-cloudflare-action.test.ts",
      "tests/repo/backup-cloudflare-action.test.ts",
    ]);
    for (const path of [
      ...targets,
      "tests/repo/repo-files.ts",
      ".github/workflows/deploy-app.yml",
      ".github/actions/deploy/action.yml",
      ".github/actions/deploy-cloudflare/action.yml",
      ".github/actions/backup-cloudflare/action.yml",
    ]) {
      expect(isCovered(path), path).toBe(true);
    }
  });

  it("folds runs of one pull request together and cancels the superseded one", () => {
    expect(workflow.concurrency?.group).toContain("github.event.pull_request.number || github.ref");
    expect(workflow.concurrency?.["cancel-in-progress"]).toBe(true);
  });
});

describe("e2e.yml", () => {
  const workflow = readWorkflow("e2e.yml");

  it("skips documents-only changes the same way on push and pull request", () => {
    expect(workflow.on.push?.["paths-ignore"]).toContain("docs/**");
    expect(workflow.on.pull_request?.["paths-ignore"]).toEqual(workflow.on.push?.["paths-ignore"]);
  });

  it("never ignores the example app, whose blog content is Markdown", () => {
    for (const pattern of workflow.on.push?.["paths-ignore"] ?? []) {
      expect(pattern).not.toMatch(/^examples\b|^\*\*\/\*\.md$/);
    }
  });
});

// `npx playwright install --with-deps chromium` ran apt against the runner's Ubuntu mirror within a 5-minute step, and
// a slow mirror failed the theme-notion visual job before any test ran (#820). The browser now comes from a cache
// keyed on the Playwright version, and apt gets a step timeout long enough to wait out a slow mirror.
const CHROMIUM_ACTION = "./.github/actions/playwright-chromium";

describe.each([
  ["themes.yml", "visual"],
  ["e2e.yml", "e2e"],
])("%s → %s installs Chromium", (name, jobId) => {
  const job = readWorkflow(name).jobs[jobId];
  const install = job?.steps?.find((step) => step.name === "Install Chromium");

  it("through the shared cached action", () => {
    expect(install?.uses).toBe(CHROMIUM_ACTION);
    expect(install?.run).toBeUndefined();
  });

  it("within a step timeout that waits out a slow mirror and still ends before the job's", () => {
    expect(install?.["timeout-minutes"]).toBeGreaterThanOrEqual(15);
    if (job?.["timeout-minutes"] !== undefined) {
      expect(install?.["timeout-minutes"]).toBeLessThan(job["timeout-minutes"]);
    }
  });
});

describe("the playwright-chromium action", () => {
  interface CompositeAction {
    runs: { using: string; steps: Step[] };
  }
  const action = parse(
    readFileSync(join(REPO_ROOT, ".github/actions/playwright-chromium/action.yml"), "utf8"),
  ) as CompositeAction;
  const steps = action.runs.steps;
  const cache = steps.find((step) => step.uses?.startsWith("actions/cache@"));

  it("caches Playwright's browsers keyed on the installed playwright-core version", () => {
    expect(action.runs.using).toBe("composite");
    expect(cache?.with?.path).toBe("~/.cache/ms-playwright");
    expect(cache?.with?.key).toContain("steps.version.outputs.playwright");
    const version = steps.find((step) => step.with === undefined && step.run?.includes("playwright-core/package.json"));
    expect(version?.run).toContain("$GITHUB_OUTPUT");
  });

  it("downloads the browser only on a cache miss and installs the system packages on its own", () => {
    const browser = steps.find((step) => step.run?.includes("npx playwright install chromium"));
    expect(browser?.run).not.toContain("--with-deps");
    expect(browser?.if).toContain("cache-hit != 'true'");
    expect(steps.some((step) => step.run?.includes("npx playwright install-deps chromium"))).toBe(true);
  });
});

describe("release.yml", () => {
  it("dry-runs on pull requests only when the release machinery changes", () => {
    const paths = readWorkflow("release.yml").on.pull_request?.paths ?? [];
    expect(paths).toContain("scripts/release/**");
    expect(paths).toContain("**/package.json");
    expect(paths).toContain(".github/workflows/release.yml");
  });
});

describe.each(REUSABLE)("reusable %s", (name) => {
  it("gives every job a timeout", () => {
    for (const [id, job] of Object.entries(readWorkflow(name).jobs)) {
      expect(job["timeout-minutes"], `${name} → ${id}`).toBeGreaterThan(0);
    }
  });
});

describe("the reusable workflows", () => {
  it("include blog-links.yml and deploy-app.yml", () => {
    expect(REUSABLE).toEqual(expect.arrayContaining(["blog-links.yml", "deploy-app.yml"]));
  });

  it.each(["blog-links.yml", "deploy-app.yml"])("%s lets the caller skip heavy folders at checkout", (name) => {
    const checkouts = Object.values(readWorkflow(name).jobs)
      .flatMap((job) => job.steps ?? [])
      .filter((step) => step.uses?.startsWith("actions/checkout@"));
    expect(checkouts.some((step) => step.with?.["sparse-checkout"] === "${{ inputs.sparse-checkout }}")).toBe(true);
  });
});

// worktree.cloudState "action" (issue #1793): item branches never write roadmap.md or context/state.json; the
// roadmap-sync workflow settles both on master after every merge, one run at a time, and then starts the doctor.
describe("doctor.yml", () => {
  const workflow = readWorkflow("doctor.yml");

  it("runs the context-doctor job on every pull request, every push to master and on demand, unfiltered", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["pull_request", "push", "workflow_dispatch"]);
    expect(workflow.on.push?.branches).toEqual(["master"]);
    for (const trigger of Object.values(workflow.on)) {
      expect(trigger?.paths).toBeUndefined();
      expect(trigger?.["paths-ignore"]).toBeUndefined();
    }
    expect(Object.keys(workflow.jobs)).toEqual(["context-doctor"]);
    expect(workflow.jobs["context-doctor"]?.steps?.some((step) => step.run === "npx --no softure-skills doctor")).toBe(true);
    expect(workflow.jobs["context-doctor"]?.["timeout-minutes"]).toBeGreaterThan(0);
  });

  // The doctor compares a pull request's head with its parent to tell whether the branch wrote context/state.json
  // (`state-written-on-branch`); a one-commit checkout cannot, and skills 0.56.0 fails it as ci-doctor-checkout-depth.
  it("checks out the head and its parent, so the doctor can tell what the branch wrote", () => {
    const checkouts = (workflow.jobs["context-doctor"]?.steps ?? []).filter((step) => step.uses?.startsWith("actions/checkout@"));
    expect(checkouts).toHaveLength(1);
    expect(checkouts[0]?.with?.["fetch-depth"]).toBe(2);
  });

  it("is the only workflow with the context-doctor job, so a sync starts the doctor alone", () => {
    expect(readWorkflow("ci.yml").jobs["context-doctor"]).toBeUndefined();
  });
});

describe("roadmap-sync.yml", () => {
  const workflow = readWorkflow("roadmap-sync.yml");
  const text = readFileSync(join(WORKFLOWS_DIR, "roadmap-sync.yml"), "utf8");

  it("runs after every push to master and on demand, one run at a time", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(workflow.on.push?.branches).toEqual(["master"]);
    expect(workflow.concurrency).toEqual({ group: "roadmap-sync", "cancel-in-progress": false });
  });

  it("settles the roadmap with the skills version of the lockfile", () => {
    expect(text).toMatch(/softure-skills roadmap-sync/);
    expect(text).toContain("node_modules/@softure-ai/skills");
  });

  // @softure-ai/skills 0.52.0 (issue #2026): the flag, not the npm_config_ignore_scripts variable, skips install scripts.
  it("runs the skills CLI pinned and without install scripts", () => {
    expect(text).toMatch(/npx --yes --ignore-scripts --package "@softure-ai\/skills@\$\{version\}" softure-skills roadmap-sync/u);
    expect(text).not.toContain("npm_config_ignore_scripts");
    expect(findUnpinnedNpx(text)).toEqual([]);
  });

  // master's ruleset requires a pull request, and GITHUB_TOKEN cannot bypass it: the sync lands as a bot pull request.
  it("lands the sync commit through a pull request it merges, then starts doctor.yml on master", () => {
    expect(text).toMatch(/repos\/\$\{\{ github\.repository \}\}\/pulls/);
    expect(text).toContain("/merge");
    expect(text).toContain("actions/workflows/doctor.yml/dispatches");
  });

  it("gives every job a timeout", () => {
    for (const [id, job] of Object.entries(workflow.jobs)) {
      expect(job["timeout-minutes"], id).toBeGreaterThan(0);
    }
  });
});

describe("Stripe", () => {
  it("is never called from CI: no workflow reads a Stripe key", () => {
    for (const name of readdirSync(WORKFLOWS_DIR)) {
      expect(readFileSync(join(WORKFLOWS_DIR, name), "utf8"), name).not.toContain("STRIPE_SECRET_KEY");
    }
  });
});
