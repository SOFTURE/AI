// @ts-check
// The files a CI run's change touches, read through the GitHub CLI: a pull request's files, or the compare of a push
// to master. Used by scripts/ci/affected.mjs (ci.yml, e2e.yml) and scripts/ci/codeql-languages.mjs (codeql.yml).
//
// A manual or scheduled run, a list the API cut short, or any failure to list the files lists nothing and says why:
// the caller then runs everything, since a skipped job must never hide a red one.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * @typedef {{ kind: "files", files: string[] } | { kind: "all", reason: string }} ChangeFiles
 * @typedef {{ pull_request?: { number?: number, base?: { sha?: string } }, before?: string, after?: string }} ChangeEvent
 * @typedef {(args: string[]) => string[]} GhLines the lines `gh api <args>` prints
 */

/** The GitHub API lists at most this many files of a compare; a longer change reaches everything. */
export const COMPARE_FILE_LIMIT = 300;
/** The GitHub API lists at most this many files of a pull request. */
export const PULL_REQUEST_FILE_LIMIT = 3000;

/**
 * Reads the event payload of the run (`GITHUB_EVENT_PATH`).
 * @param {string} path
 * @returns {ChangeEvent}
 */
function readEvent(path) {
  /** @type {unknown} */
  const event = JSON.parse(readFileSync(path, "utf8"));
  if (typeof event !== "object" || event === null || Array.isArray(event)) {
    throw new Error(`Reading the event ${path}: not a JSON object`);
  }
  return /** @type {ChangeEvent} */ (event);
}

/** @type {GhLines} */
function runGh(args) {
  return execFileSync("gh", ["api", ...args], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line !== "");
}

/**
 * The base the change is compared with: the pull request's base commit, or the commit before the push.
 * @param {NodeJS.ProcessEnv} env
 * @returns {string}
 */
export function getChangeBase(env) {
  const event = readEvent(env.GITHUB_EVENT_PATH ?? "");
  return env.GITHUB_EVENT_NAME === "pull_request"
    ? String(event.pull_request?.base?.sha)
    : String(event.before);
}

/**
 * Lists the files of the run's change, or says why the whole tree counts as changed.
 * @param {NodeJS.ProcessEnv} env
 * @param {GhLines} [gh]
 * @returns {ChangeFiles}
 */
export function listChangeFiles(env, gh = runGh) {
  const repository = env.GITHUB_REPOSITORY ?? "";
  try {
    const event = readEvent(env.GITHUB_EVENT_PATH ?? "");
    if (env.GITHUB_EVENT_NAME === "pull_request") {
      const files = gh([
        "--paginate",
        `repos/${repository}/pulls/${String(event.pull_request?.number)}/files`,
        "--jq",
        ".[].filename",
      ]);
      return files.length >= PULL_REQUEST_FILE_LIMIT
        ? { kind: "all", reason: `${files.length} files` }
        : { kind: "files", files };
    }
    if (
      env.GITHUB_EVENT_NAME === "push" &&
      typeof event.before === "string" &&
      !/^0+$/.test(event.before)
    ) {
      return listCompareFiles({
        repository,
        base: event.before,
        head: String(event.after),
        gh,
      });
    }
    return {
      kind: "all",
      reason: `a ${env.GITHUB_EVENT_NAME ?? "unknown"} run`,
    };
  } catch (error) {
    return {
      kind: "all",
      reason: `listing the changed files failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Lists the files between two commits (the compare API), or says why the whole tree counts as changed. A master push
 * in ci.yml compares its tested base with its head this way (scripts/ci/tested-base.mjs).
 * @param {{ repository: string, base: string, head: string, gh?: GhLines }} options
 * @returns {ChangeFiles}
 */
export function listCompareFiles({ repository, base, head, gh = runGh }) {
  const files = gh([
    `repos/${repository}/compare/${base}...${head}`,
    "--jq",
    ".files[].filename",
  ]);
  return files.length >= COMPARE_FILE_LIMIT
    ? { kind: "all", reason: `${files.length} files` }
    : { kind: "files", files };
}
