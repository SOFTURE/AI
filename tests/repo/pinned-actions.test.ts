import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findUnpinnedActions } from "@softure-ai/deploy/testing";
import { describe, expect, it } from "vitest";
import { listRepoFiles, REPO_ROOT } from "./repo-files.js";

// Every third-party action and reusable workflow the repository's workflows, composite actions, shipped templates and
// examples call is pinned to a full commit SHA (issue #1727): an adopting app pins SOFTURE's workflows to a commit,
// and a moving tag inside them would still let a third party change what runs in the app's jobs, secrets included.
// First-party `SOFTURE/AI` refs are exempt: the examples tell the app to pin them to its release commit.

const WORKFLOW_FILE = /(^|\/)\.github\/(workflows|actions)\/|\.ya?ml(\.tmpl)?$/u;
const FIRST_PARTY = ["SOFTURE"];
const PINNED_USES = /^\s*(?:-\s+)?uses:\s*['"]?[A-Za-z0-9_.-]+\/[^@\s'"]+@[0-9a-f]{40}['"]?(.*)$/u;
const VERSION_COMMENT = /^\s+# v\d+\.\d+\.\d+$/u;

function readWorkflowFiles(): { path: string; text: string }[] {
  return listRepoFiles()
    .filter((path) => WORKFLOW_FILE.test(path) && !path.includes("node_modules/"))
    .map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), "utf8") }))
    .filter(({ text }) => /^\s*(?:-\s+)?uses:/mu.test(text));
}

describe("third-party actions (issue #1727)", () => {
  const files = readWorkflowFiles();

  it("reads the workflows, the composite actions and the deploy templates", () => {
    const paths = files.map((file) => file.path);
    expect(paths).toContain(".github/actions/deploy/action.yml");
    expect(paths).toContain(".github/workflows/deploy-app.yml");
    expect(paths).toContain("tools/deploy/templates/cloudflare/.github/workflows/deploy.yml.tmpl");
    expect(paths).toContain("modules/backup/examples/backup-verify.yml");
  });

  it("pins every one to a full commit SHA", () => {
    const unpinned = files.flatMap(({ path, text }) =>
      findUnpinnedActions(text, { allowOwners: FIRST_PARTY }).map((finding) => `${path}:${finding.line} ${finding.uses}`),
    );
    expect(unpinned).toEqual([]);
  });

  it("names the release of every pin in a trailing comment, as Dependabot updates it", () => {
    const missing = files.flatMap(({ path, text }) =>
      text.split("\n").flatMap((line, index) => {
        const rest = PINNED_USES.exec(line)?.[1];
        return rest === undefined || VERSION_COMMENT.test(rest) ? [] : [`${path}:${index + 1}`];
      }),
    );
    expect(missing).toEqual([]);
  });
});
