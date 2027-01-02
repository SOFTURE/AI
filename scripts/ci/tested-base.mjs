// @ts-check
// What a push to master has to test again (scripts/ci/affected.mjs, the `changes` job of ci.yml).
//
// A green ci run on master means "this tree is tested": the release gate (scripts/release/master-gates.mjs) skips its
// gates on it. A push therefore tests what changed since the newest first-parent ancestor whose ci run on master
// succeeded (the tested base), not since the commit before it, which may be red or still running. A pull request's
// green run already tested the pushed tree when the merge commit it tested holds the pushed content and its first
// parent the tested base's content: then nothing runs again. A workflow with a path filter (e2e.yml, themes.yml)
// counts only the files the filter lets it read, so a `context/` commit of the roadmap sync between two merges does not
// stop a reuse; ci.yml has no filter and needs identical trees. A failed full run (the daily schedule or a manual run) on the way means something outside any reached scope
// broke, so everything runs until a run is green again. Any failure to read the history also runs everything.
import { execFileSync } from "node:child_process";

/** The step of the `changes` job that names the merge commit a pull request run tested (`github.sha`). */
export const TESTED_COMMIT_STEP = "Tested merge commit";
/** How many first-parent ancestors a push looks through for a green run. */
export const FIRST_PARENT_WINDOW = 30;
/** How many of the newest master runs of the workflow are read. */
const MASTER_RUN_WINDOW = 100;
const SHA_PATTERN = /^[0-9a-f]{40}$/;
/** How many trees one reuse check may read through the API; beyond it the push is not reused. */
const TREE_READ_BUDGET = 40;

/**
 * @typedef {{ headSha: string, event: string, status: string, conclusion: string | null, url: string }} MasterRun
 * @typedef {{ kind: "base", sha: string } | { kind: "all", reason: string }} TestedBase
 * @typedef {{ tree: string, parentTree: string }} CommitShape a tested merge commit's tree and its first parent's tree
 * @typedef {{ kind: "all" } | { kind: "paths" | "ignore", patterns: string[] }} PathFilter
 * @typedef {{ path: string, type: string, sha: string }} TreeEntry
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
 * The path filter of a workflow (its `on.push` `paths` or `paths-ignore`), one pattern a line in `CI_REUSE_PATHS` or
 * `CI_REUSE_PATHS_IGNORE`: only files it can read count when two trees are compared. Without one every file counts.
 * @param {NodeJS.ProcessEnv} env
 * @returns {PathFilter}
 */
export function readPathFilter(env) {
  const paths = splitPatterns(env.CI_REUSE_PATHS);
  if (paths.length > 0) return { kind: "paths", patterns: paths };
  const ignored = splitPatterns(env.CI_REUSE_PATHS_IGNORE);
  if (ignored.length > 0) return { kind: "ignore", patterns: ignored };
  return { kind: "all" };
}

/**
 * @param {string | undefined} value
 * @returns {string[]}
 */
function splitPatterns(value) {
  return (value ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * A GitHub filter pattern as a regular expression: `*` and `?` stay within a folder, `**` crosses folders.
 * @param {string} pattern
 * @returns {RegExp}
 */
function toPatternRegExp(pattern) {
  let source = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern.charAt(index);
    if (char === "*" && pattern.charAt(index + 1) === "*") {
      index += 1;
      if (pattern.charAt(index + 1) === "/") {
        index += 1;
        source += "(?:[^/]+/)*";
      } else source += ".*";
    } else if (char === "*") source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}

/**
 * Whether a change of the file can change the workflow's result.
 * @param {PathFilter} filter
 * @param {string} path
 * @returns {boolean}
 */
export function isRelevantPath(filter, path) {
  if (filter.kind === "all") return true;
  const matched = filter.patterns.some((pattern) =>
    toPatternRegExp(pattern).test(path),
  );
  return filter.kind === "paths" ? matched : !matched;
}

/**
 * Whether a folder can hold a file the workflow reads; answers true when in doubt.
 * @param {PathFilter} filter
 * @param {string} folder
 * @returns {boolean}
 */
function mayHoldRelevantPaths(filter, folder) {
  const prefix = `${folder}/`;
  if (filter.kind === "all") return true;
  if (filter.kind === "ignore") {
    return !filter.patterns.some((pattern) => {
      const covered = pattern.endsWith("/**") ? pattern.slice(0, -2) : null;
      return (
        covered !== null && !/[*?]/.test(covered) && prefix.startsWith(covered)
      );
    });
  }
  return filter.patterns.some((pattern) => {
    const literal = pattern.slice(0, pattern.search(/[*?]|$/));
    return literal.startsWith(prefix) || prefix.startsWith(literal);
  });
}

/**
 * The first file the workflow reads that differs between two trees, or null. Walks folder by folder and descends only
 * into folders whose SHA differs and that can hold a file the workflow reads.
 * @param {{ filter: PathFilter, left: string, right: string, readTree: (sha: string) => TreeEntry[], budget: { left: number } }} options
 * @returns {string | null}
 */
function findRelevantDifference({ filter, left, right, readTree, budget }) {
  /**
   * @param {string | null} leftSha
   * @param {string | null} rightSha
   * @param {string} prefix
   * @returns {string | null}
   */
  function walk(leftSha, rightSha, prefix) {
    if (leftSha === rightSha) return null;
    /**
     * @param {string | null} sha
     * @returns {Map<string, TreeEntry>}
     */
    const read = (sha) => {
      if (sha === null) return new Map();
      budget.left -= 1;
      if (budget.left < 0)
        throw new Error("the tree comparison ran over its budget");
      return new Map(readTree(sha).map((entry) => [entry.path, entry]));
    };
    const leftEntries = read(leftSha);
    const rightEntries = read(rightSha);
    for (const name of new Set([
      ...leftEntries.keys(),
      ...rightEntries.keys(),
    ])) {
      const l = leftEntries.get(name);
      const r = rightEntries.get(name);
      if (l?.sha === r?.sha && l?.type === r?.type) continue;
      const path = `${prefix}${name}`;
      if (
        [l, r].some((entry) => entry !== undefined && entry.type !== "tree") &&
        isRelevantPath(filter, path)
      )
        return path;
      if (!mayHoldRelevantPaths(filter, path)) continue;
      const found = walk(
        l?.type === "tree" ? l.sha : null,
        r?.type === "tree" ? r.sha : null,
        `${path}/`,
      );
      if (found !== null) return found;
    }
    return null;
  }
  return walk(left, right, "");
}

/**
 * Whether a pull request run tested what the push holds: its merge commit has the pushed content and its first parent
 * the content of the tested base, counting only files the workflow reads. Without a path filter that is tree identity
 * and reads no tree. A tree that cannot be read, or a comparison over its budget, answers false.
 * @param {{ filter: PathFilter, head: string, base: string, tested: { tree: string, parentTree: string }, readTree: (sha: string) => TreeEntry[], budget?: number }} options
 *   `head`, `base`: the tree SHAs of the pushed commit and of the tested base
 * @returns {boolean}
 */
export function isSameTestedContent({
  filter,
  head,
  base,
  tested,
  readTree,
  budget = TREE_READ_BUDGET,
}) {
  if (filter.kind === "all")
    return tested.tree === head && tested.parentTree === base;
  try {
    const left = { left: budget };
    return (
      findRelevantDifference({
        filter,
        left: tested.parentTree,
        right: base,
        readTree,
        budget: left,
      }) === null &&
      findRelevantDifference({
        filter,
        left: tested.tree,
        right: head,
        readTree,
        budget: left,
      }) === null
    );
  } catch {
    return false;
  }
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
      const commit = readCommit({ repository, sha: tested });
      const parent = readCommit({
        repository,
        sha: asString(asRecord(asArray(commit.parents)[0]).sha),
      });
      return [
        {
          commit: {
            tree: asString(asRecord(commit.tree).sha),
            parentTree: asString(asRecord(parent.tree).sha),
          },
          url: asString(run.html_url),
          sha: tested,
        },
      ];
    }),
  );
}

/**
 * @param {{ repository: string, sha: string }} options
 * @returns {Record<string, unknown>}
 */
function readCommit({ repository, sha }) {
  if (!SHA_PATTERN.test(sha)) throw new Error(`not a commit SHA: "${sha}"`);
  return asRecord(readApi([`repos/${repository}/git/commits/${sha}`]));
}

/**
 * One level of a tree through the Git Data API (the merge commit a pull request run tested is not checked out).
 * @param {{ repository: string, sha: string }} options
 * @returns {TreeEntry[]}
 */
function readApiTree({ repository, sha }) {
  const body = asRecord(readApi([`repos/${repository}/git/trees/${sha}`]));
  if (body.truncated === true)
    throw new Error(`the tree ${sha} came back truncated`);
  return asArray(body.tree).map((value) => {
    const entry = asRecord(value);
    return {
      path: asString(entry.path),
      type: asString(entry.type),
      sha: asString(entry.sha),
    };
  });
}

/**
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

/**
 * What a push of HEAD to master tests: nothing (a pull request run tested the same content on the same tested base,
 * counting only the files the workflow's path filter lets it read), the changes since the tested base, or everything.
 * Needs the first-parent history checked out (fetch-depth) and `gh` with actions: read.
 * @param {{ repository: string, workflow: string, filter?: PathFilter }} options
 * @returns {MasterPlan}
 */
export function planMasterPush({
  repository,
  workflow,
  filter = { kind: "all" },
}) {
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
    const head = git(["rev-parse", "HEAD^{tree}"]);
    const baseTree = git(["rev-parse", `${base.sha}^{tree}`]);
    for (const tested of readTestedMergeCommits({
      repository,
      workflow,
      sha,
    })) {
      if (
        isSameTestedContent({
          filter,
          head,
          base: baseTree,
          tested: tested.commit,
          readTree: (tree) => readApiTree({ repository, sha: tree }),
        })
      )
        return { kind: "reused", url: tested.url, tested: tested.sha };
    }
    return base;
  } catch (error) {
    return {
      kind: "all",
      reason: `reading the tested base failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
