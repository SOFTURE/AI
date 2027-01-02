// @ts-check
// What a push to master has to test again (scripts/ci/affected.mjs, the `changes` job of ci.yml).
//
// A green ci run on master means "this tree is tested": the release gate (scripts/release/master-gates.mjs) skips its
// gates on it. A push therefore tests what changed since the newest first-parent ancestor whose ci run on master
// succeeded (the tested base), not since the commit before it, which may be red or still running. A pull request's
// green run already tested the pushed tree when it tested the identical tree on that same base: then nothing runs
// again. A failed full run (the daily schedule or a manual run) on the way means something outside any reached scope
// broke, so everything runs until a run is green again. Any failure to read the history also runs everything.
import { execFileSync } from "node:child_process";

/** The step of the `changes` job that names the merge commit a pull request run tested (`github.sha`). */
export const TESTED_COMMIT_STEP = "Tested merge commit";
/** How many first-parent ancestors a push looks through for a green run. */
export const FIRST_PARENT_WINDOW = 30;
/** How many of the newest master runs of the workflow are read. */
const MASTER_RUN_WINDOW = 100;
const SHA_PATTERN = /^[0-9a-f]{40}$/;

/**
 * @typedef {{ headSha: string, event: string, status: string, conclusion: string | null, url: string }} MasterRun
 * @typedef {{ kind: "base", sha: string } | { kind: "all", reason: string }} TestedBase
 * @typedef {{ tree: string, firstParent: string }} CommitShape
 * @typedef {{ name?: string, steps?: { name?: string }[] }} RunJob
 * @typedef {{ kind: "reused", url: string, tested: string } | { kind: "base", sha: string } | { kind: "all", reason: string }} MasterPlan
 */

/**
 * The newest first-parent ancestor whose ci run on master succeeded.
 * @param {{ firstParents: string[], runs: MasterRun[] }} options `firstParents` newest first, starting at the parent
 * @returns {TestedBase}
 */
export function findTestedBase({ firstParents, runs }) {
  for (const sha of firstParents) {
    const completed = runs.filter(
      (run) => run.headSha === sha && run.status === "completed",
    );
    const redFullRun = completed.find(
      (run) => run.event !== "push" && run.conclusion === "failure",
    );
    if (redFullRun)
      return {
        kind: "all",
        reason: `the ${redFullRun.event} run of ${sha} failed (${redFullRun.url})`,
      };
    if (completed.some((run) => run.conclusion === "success"))
      return { kind: "base", sha };
  }
  return {
    kind: "all",
    reason: `no green ci run on master among the last ${String(firstParents.length)} commits`,
  };
}

/**
 * Whether a pull request run tested exactly the pushed tree: the same tree, on the same first parent, which is the
 * tested base.
 * @param {{ head: CommitShape, base: string, tested: CommitShape[] }} options
 * @returns {boolean}
 */
export function isSameTestedTree({ head, base, tested }) {
  return (
    head.firstParent === base &&
    tested.some(
      (commit) =>
        commit.tree === head.tree && commit.firstParent === head.firstParent,
    )
  );
}

/**
 * The merge commit a pull request run named in its `Tested merge commit <sha>` step, or null.
 * @param {RunJob[]} jobs
 * @returns {string | null}
 */
export function readTestedCommit(jobs) {
  const prefix = `${TESTED_COMMIT_STEP} `;
  for (const job of jobs) {
    for (const step of job.steps ?? []) {
      const sha = step.name?.startsWith(prefix)
        ? step.name.slice(prefix.length).trim()
        : "";
      if (SHA_PATTERN.test(sha)) return sha;
    }
  }
  return null;
}

/**
 * @param {string[]} args
 * @returns {unknown}
 */
function readApi(args) {
  /** @type {unknown} */
  const body = JSON.parse(
    execFileSync("gh", ["api", ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  return body;
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function asRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : {};
}

/**
 * @param {unknown} value
 * @returns {unknown[]}
 */
function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function asString(value) {
  return typeof value === "string" ? value : "";
}

/**
 * The newest runs of the workflow on master (pushes, the schedule and manual runs).
 * @param {{ repository: string, workflow: string }} options
 * @returns {MasterRun[]}
 */
function readMasterRuns({ repository, workflow }) {
  const body = asRecord(
    readApi([
      `repos/${repository}/actions/workflows/${workflow}/runs?branch=master&per_page=${String(MASTER_RUN_WINDOW)}`,
    ]),
  );
  return asArray(body.workflow_runs).map((value) => {
    const run = asRecord(value);
    return {
      headSha: asString(run.head_sha),
      event: asString(run.event),
      status: asString(run.status),
      conclusion: typeof run.conclusion === "string" ? run.conclusion : null,
      url: asString(run.html_url),
    };
  });
}

/**
 * The merge commits that green pull-request runs of the workflow tested for the pull request merged as `sha`, with the
 * run that tested each.
 * @param {{ repository: string, workflow: string, sha: string }} options
 * @returns {{ commit: CommitShape, url: string, sha: string }[]}
 */
function readTestedMergeCommits({ repository, workflow, sha }) {
  const heads = asArray(readApi([`repos/${repository}/commits/${sha}/pulls`]))
    .map(asRecord)
    .filter((pull) => pull.merged_at !== null && pull.merge_commit_sha === sha)
    .map((pull) => asString(asRecord(pull.head).sha))
    .filter((head) => SHA_PATTERN.test(head));
  return heads.flatMap((head) =>
    asArray(
      asRecord(
        readApi([
          `repos/${repository}/actions/workflows/${workflow}/runs?event=pull_request&status=success&head_sha=${head}&per_page=10`,
        ]),
      ).workflow_runs,
    ).flatMap((value) => {
      const run = asRecord(value);
      const jobs = asArray(
        asRecord(
          readApi([
            `repos/${repository}/actions/runs/${String(run.id)}/jobs?per_page=100`,
          ]),
        ).jobs,
      );
      const tested = readTestedCommit(/** @type {RunJob[]} */ (jobs));
      if (tested === null) return [];
      const commit = asRecord(
        readApi([`repos/${repository}/git/commits/${tested}`]),
      );
      return [
        {
          commit: {
            tree: asString(asRecord(commit.tree).sha),
            firstParent: asString(asRecord(asArray(commit.parents)[0]).sha),
          },
          url: asString(run.html_url),
          sha: tested,
        },
      ];
    }),
  );
}

/**
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

/**
 * What a push of HEAD to master tests: nothing (a pull request run tested the identical tree), the changes since the
 * tested base, or everything. Needs the first-parent history checked out (fetch-depth) and `gh` with actions: read.
 * @param {{ repository: string, workflow: string }} options
 * @returns {MasterPlan}
 */
export function planMasterPush({ repository, workflow }) {
  try {
    const sha = git(["rev-parse", "HEAD"]);
    const firstParents = git([
      "rev-list",
      "--first-parent",
      `--max-count=${String(FIRST_PARENT_WINDOW)}`,
      "HEAD~1",
    ])
      .split("\n")
      .filter((line) => line !== "");
    const base = findTestedBase({
      firstParents,
      runs: readMasterRuns({ repository, workflow }),
    });
    if (base.kind === "all") return base;
    const head = {
      tree: git(["rev-parse", "HEAD^{tree}"]),
      firstParent: firstParents[0] ?? "",
    };
    if (head.firstParent === base.sha) {
      for (const tested of readTestedMergeCommits({
        repository,
        workflow,
        sha,
      })) {
        if (isSameTestedTree({ head, base: base.sha, tested: [tested.commit] }))
          return { kind: "reused", url: tested.url, tested: tested.sha };
      }
    }
    return base;
  } catch (error) {
    return {
      kind: "all",
      reason: `reading the tested base failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
