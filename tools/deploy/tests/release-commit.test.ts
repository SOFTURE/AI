import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planReleaseCommit, RELEASE_COMMIT_FILE } from "../scripts/write-release-commit.mjs";
import { resolveWorkflowsRef } from "../src/cli/init-command.js";
import { parseReleaseCommit } from "../src/init/release-commit.js";

const COMMIT = "8d8b8e5a7c246b9afe4e92dc055105f042af37ab";
const RELEASE_ENV = { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "deploy@0.7.30" };

describe("planReleaseCommit, the stamp of a release build", () => {
  it("stamps the checked-out commit in the release of the package's own tag", () => {
    expect(planReleaseCommit({ env: RELEASE_ENV, version: "0.7.30", readHead: () => `${COMMIT}\n` })).toEqual({
      tag: "deploy@0.7.30",
      commit: COMMIT,
    });
  });

  it("stamps nothing in another package's release, a branch build or a local build", () => {
    const readHead = (): string => COMMIT;
    expect(planReleaseCommit({ env: { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "core@0.7.30" }, version: "0.7.30", readHead })).toBeNull();
    expect(planReleaseCommit({ env: { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "deploy@0.7.29" }, version: "0.7.30", readHead })).toBeNull();
    expect(planReleaseCommit({ env: { GITHUB_REF_TYPE: "branch", GITHUB_REF_NAME: "deploy@0.7.30" }, version: "0.7.30", readHead })).toBeNull();
    expect(planReleaseCommit({ env: {}, version: "0.7.30", readHead })).toBeNull();
  });

  it("fails the release build when HEAD is no full commit SHA", () => {
    expect(() => planReleaseCommit({ env: RELEASE_ENV, version: "0.7.30", readHead: () => "abc123" })).toThrow(
      'Stamping the release commit of deploy@0.7.30: HEAD is not a full commit SHA ("abc123")',
    );
  });

  it("runs in the package's build, after the bundle", () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { scripts: { build: string } };
    expect(manifest.scripts.build).toMatch(/bundle-cli\.mjs && node scripts\/write-release-commit\.mjs$/);
    expect(RELEASE_COMMIT_FILE).toBe("dist/release-commit.json");
  });
});

describe("parseReleaseCommit", () => {
  it("returns the commit of the running version's tag", () => {
    expect(parseReleaseCommit(JSON.stringify({ tag: "deploy@0.7.30", commit: COMMIT }), "0.7.30")).toBe(COMMIT);
  });

  it("ignores a stamp of another version, a malformed stamp and text that is no JSON", () => {
    expect(parseReleaseCommit(JSON.stringify({ tag: "deploy@0.7.29", commit: COMMIT }), "0.7.30")).toBeNull();
    expect(parseReleaseCommit(JSON.stringify({ tag: "deploy@0.7.30", commit: "master" }), "0.7.30")).toBeNull();
    expect(parseReleaseCommit("{", "0.7.30")).toBeNull();
  });
});

describe("resolveWorkflowsRef", () => {
  it("pins the release's own commit when no ref is asked for", () => {
    expect(resolveWorkflowsRef({ flag: undefined, releaseCommit: COMMIT })).toBe(COMMIT);
  });

  it("prefers --workflows-ref, master included", () => {
    const other = "0123456789abcdef0123456789abcdef01234567";
    expect(resolveWorkflowsRef({ flag: other, releaseCommit: COMMIT })).toBe(other);
    expect(resolveWorkflowsRef({ flag: "master", releaseCommit: COMMIT })).toBe("master");
  });

  it("falls back to master in a build that carries no release commit", () => {
    expect(resolveWorkflowsRef({ flag: undefined, releaseCommit: null })).toBe("master");
  });
});
