// @ts-check
// Stamps the commit of this package's release into the build: `node scripts/write-release-commit.mjs`, run by the
// package's `build` after the bundle.
//
// In the release of its own tag (`release.yml` on `deploy@<version>`, pushed or dispatched by `auto-release.yml`), the
// checkout is the tag's commit; this writes `dist/release-commit.json` with the tag and that commit. `softure-deploy
// init` pins the callers' `uses:` to it, so an app runs SOFTURE/AI's workflows of exactly the release it installed
// and never the moving master. Any other build (a branch, a local build, another package's release) writes no stamp
// and removes a stale one; init then falls back to master with a warning.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The file init reads, relative to the package root. */
export const RELEASE_COMMIT_FILE = "dist/release-commit.json";

const COMMIT_SHA = /^[0-9a-f]{40}$/;

/**
 * The stamp of a release build of this package, or null when the build is no release of its own tag.
 * @param {{ env: Record<string, string | undefined>, version: string, readHead: () => string }} options
 * @returns {{ tag: string, commit: string } | null}
 */
export function planReleaseCommit(options) {
  const tag = `deploy@${options.version}`;
  if (options.env.GITHUB_REF_TYPE !== "tag" || options.env.GITHUB_REF_NAME !== tag) return null;
  const commit = options.readHead().trim();
  if (!COMMIT_SHA.test(commit)) {
    throw new Error(`Stamping the release commit of ${tag}: HEAD is not a full commit SHA (${JSON.stringify(commit)})`);
  }
  return { tag, commit };
}

function main() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  /** @type {unknown} */
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (typeof manifest !== "object" || manifest === null || !("version" in manifest) || typeof manifest.version !== "string") {
    throw new Error(`Reading ${join(root, "package.json")}: no version`);
  }
  const stamp = planReleaseCommit({
    env: process.env,
    version: manifest.version,
    readHead: () => execFileSync("git", ["rev-parse", "HEAD^{commit}"], { cwd: root, encoding: "utf8" }),
  });
  const path = join(root, RELEASE_COMMIT_FILE);
  if (stamp === null) {
    rmSync(path, { force: true });
    return;
  }
  writeFileSync(path, `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(`release commit: ${stamp.tag} is ${stamp.commit} (${RELEASE_COMMIT_FILE})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
