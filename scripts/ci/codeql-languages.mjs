// @ts-check
// Which languages CodeQL analyses in a run of .github/workflows/codeql.yml: `node scripts/ci/codeql-languages.mjs` in
// its `changes` job.
//
// A pull request or a push to master analyses a language only when its files change: JavaScript/TypeScript for a
// JS/TS source outside context/ and docs/, Python for a .py file, Actions for anything under .github/ and any
// action.yml. Markdown, manifests, the lockfile and the context/ artifacts hold nothing CodeQL analyses, so a change of
// only those analyses nothing. A schedule or manual run, a list the API cut short, a failure to list the files, or a
// change of the CodeQL workflow or these scripts analyses every language (scripts/ci/changed-files.mjs).
//
// Written to $GITHUB_OUTPUT: `languages`, a JSON array for the analysing job's matrix.
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listChangeFiles } from "./changed-files.mjs";

/** @typedef {import("./changed-files.mjs").ChangeFiles} ChangeFiles */

/** The languages the repository holds, in the order the matrix lists them. */
export const CODEQL_LANGUAGES = /** @type {const} */ ([
  "actions",
  "javascript-typescript",
  "python",
]);

/** @typedef {(typeof CODEQL_LANGUAGES)[number]} CodeqlLanguage */

/** Files whose change analyses every language: the workflow and the scripts that decide what it analyses. */
export const CODEQL_SELF_PATHS = [
  ".github/workflows/codeql.yml",
  "scripts/ci/codeql-languages.mjs",
  "scripts/ci/changed-files.mjs",
];

const JS_TS_SOURCE = /\.(?:[cm]?[jt]s|[jt]sx|vue|html?)$/u;
const NOT_CODE_FOLDERS = ["context/", "docs/"];
const ACTION_FILE = /(?:^|\/)action\.ya?ml$/u;

/**
 * The languages one changed file reaches.
 * @param {string} file
 * @returns {CodeqlLanguage[]}
 */
function getFileLanguages(file) {
  /** @type {CodeqlLanguage[]} */
  const languages = [];
  if (file.startsWith(".github/") || ACTION_FILE.test(file))
    languages.push("actions");
  if (
    JS_TS_SOURCE.test(file) &&
    !NOT_CODE_FOLDERS.some((folder) => file.startsWith(folder))
  )
    languages.push("javascript-typescript");
  if (file.endsWith(".py")) languages.push("python");
  return languages;
}

/**
 * Which languages to analyse for a change, in the order of `CODEQL_LANGUAGES`.
 * @param {ChangeFiles} changed
 * @returns {CodeqlLanguage[]}
 */
export function getCodeqlLanguages(changed) {
  if (
    changed.kind === "all" ||
    changed.files.some((file) => CODEQL_SELF_PATHS.includes(file))
  )
    return [...CODEQL_LANGUAGES];
  const reached = new Set(changed.files.flatMap(getFileLanguages));
  return CODEQL_LANGUAGES.filter((language) => reached.has(language));
}

function runCli() {
  const changed = listChangeFiles(process.env);
  console.log(
    changed.kind === "all"
      ? `Every language: ${changed.reason}.`
      : `${changed.files.length} changed files.`,
  );
  const languages = getCodeqlLanguages(changed);
  const line = `languages=${JSON.stringify(languages)}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runCli();
}
