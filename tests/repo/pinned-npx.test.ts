import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findUnpinnedNpx } from "@softure-ai/deploy/testing";
import { describe, expect, it } from "vitest";
import { listRepoFiles, REPO_ROOT } from "./repo-files.js";

// What a deploy or backup job runs, and what the server's deploy.sh runs, is pinned (issue #1971): every `npx` in the
// deploy and backup actions, the deploy workflows, the files `softure-deploy init` writes into an app and the backup
// example either runs only what the app installed (`--no-install`) or names an exact version and runs with
// `--ignore-scripts`. The CLIs themselves are self-contained bundles (scripts/bundle-cli.mjs), so the dependencies npx
// still installs are never loaded.

const PRODUCTION_FILE =
  /^(?:\.github\/actions\/(?:deploy|deploy-cloudflare|backup-cloudflare)\/|\.github\/workflows\/deploy-[^/]+\.yml$|tools\/deploy\/(?:templates|examples)\/|modules\/backup\/examples\/)/u;

function readProductionFiles(): { path: string; text: string }[] {
  return listRepoFiles()
    .filter((path) => PRODUCTION_FILE.test(path))
    .map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), "utf8") }));
}

describe("npx in production jobs and on the server (issue #1971)", () => {
  const files = readProductionFiles();

  it("reads the actions, the deploy workflows, the init templates and the examples", () => {
    const paths = files.map((file) => file.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        ".github/actions/deploy/action.yml",
        ".github/actions/deploy-cloudflare/action.yml",
        ".github/actions/backup-cloudflare/action.yml",
        ".github/workflows/deploy-report.yml",
        ".github/workflows/deploy-integration.yml",
        "tools/deploy/templates/docker/server/deploy.sh.tmpl",
        "tools/deploy/templates/Dockerfile.tmpl",
        "tools/deploy/examples/checks.yml",
        "tools/deploy/templates/cloudflare/.github/workflows/backup-verify.yml.tmpl",
        "modules/backup/examples/backup-verify.yml",
      ]),
    );
  });

  it("pins every npx or keeps it to what the app installed", () => {
    const findings = files.flatMap(({ path, text }) =>
      findUnpinnedNpx(text).map((finding) => `${path}:${finding.line} ${finding.reason}: ${finding.command}`),
    );
    expect(findings).toEqual([]);
  });

  it("runs the env render fallback of the deploy action without install scripts", () => {
    const action = files.find((file) => file.path === ".github/actions/deploy/action.yml")?.text ?? "";
    expect(action).toMatch(/"npx",\s*\[\s*"--yes",\s*"--ignore-scripts",\s*`--package=@softure-ai\/deploy@\$\{/u);
  });

  it("pins the CLIs deploy.sh runs and installs the helper image's CLIs without install scripts", () => {
    const script = files.find((file) => file.path === "tools/deploy/templates/docker/server/deploy.sh.tmpl")?.text ?? "";
    expect(script).toMatch(/^DEPLOY_CLI="@softure-ai\/deploy@\{\{cliVersion\}\}"$/mu);
    expect(script).toMatch(/^BACKUP_CLI="@softure-ai\/backup@\{\{backupCliVersion\}\}"$/mu);
    const installs = script.match(/npm install --global[^"]*/gu) ?? [];
    expect(installs.length).toBeGreaterThan(0);
    for (const install of installs) expect(install).toContain("--ignore-scripts");
  });
});
