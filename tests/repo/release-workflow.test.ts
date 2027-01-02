import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readWorkflow(name: string): string {
  return readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8");
}

// A tag release repeats `npm test` (release.yml, step "Gates"), and that suite fails in CI without
// the Postgres server and browser that ci.yml gives its test job (foundation/db/tests/postgres-env.test.ts).
// The first tag release (2026-10-05) failed exactly there, so the release job must carry the same setup.
const TEST_ENVIRONMENT_LINES = [
  "SOFTURE_TEST_POSTGRES_URL: postgresql://postgres:postgres@localhost:5432/postgres",
  "PLAYWRIGHT_CHROMIUM_PATH: /usr/bin/google-chrome",
  "image: postgres:16",
  '--health-cmd "pg_isready -U postgres"',
];

describe("the release workflow's test gate", () => {
  it.each(TEST_ENVIRONMENT_LINES)("has the test environment line ci.yml has: %s", (line) => {
    expect(readWorkflow("ci.yml")).toContain(line);
    expect(readWorkflow("release.yml")).toContain(line);
  });
});

// npm reads `dir/file.tgz` as a GitHub `owner/repo` shorthand and tries `git ls-remote` on it; only a
// path starting with `./` or `/` is a local tarball. The 0.1.1 release failed every stage this way.
describe("the release workflow's npm publish commands", () => {
  it("give npm the tarball as an explicit relative path", () => {
    const commands = readWorkflow("release.yml")
      .split("\n")
      .filter((line) => /\bnpm (stage )?publish "/.test(line));
    expect(commands.length).toBeGreaterThan(0);
    for (const command of commands) expect(command).toMatch(/publish "\.\/release-out\//);
  });
});

// A package that is already on npm must publish through its trusted publisher alone, so a release proves
// OIDC works and NPM_TOKEN can be deleted. Passing the secret as NODE_AUTH_TOKEN to the whole step let
// npm authenticate with the token whenever it was set, and nothing showed which path published a version.
describe("the release workflow's npm authentication", () => {
  it("hands NPM_TOKEN to npm only for a package that is not on npm yet", () => {
    const workflow = readWorkflow("release.yml");
    expect(workflow).not.toMatch(/NODE_AUTH_TOKEN: \$\{\{ secrets\.NPM_TOKEN \}\}/);
    expect(workflow).toContain(
      [
        '          if [ "$known" = yes ]; then',
        '            echo "::notice::${NAME} is on npm: publishing through its trusted publisher (OIDC), without NPM_TOKEN."',
        '          elif [ -n "$NPM_TOKEN" ]; then',
        '            echo "::notice::${NAME} is not on npm yet: its first publish uses NPM_TOKEN."',
        '            export NODE_AUTH_TOKEN="$NPM_TOKEN"',
      ].join("\n"),
    );
  });
});

// npm takes a version as soon as its release passes, as in SOFTURE/SKILLS (owner, 2026-10-06): a staged
// publish waited for the owner's approval on npmjs.com for every package of every release.
describe("the release workflow's npm publish", () => {
  it("publishes directly instead of staging for approval", () => {
    const workflow = readWorkflow("release.yml");
    expect(workflow).not.toContain("npm stage publish");
    expect(workflow).toContain('npm publish "./release-out/${TARBALL}" --provenance --access public');
  });
});

// A tag release repeated typecheck, lint and the whole suite on one runner (20 to 30 minutes) for a commit that ci.yml
// had already tested on its push to master. It skips them only on a successful master run of that commit.
describe("the release workflow's gates", () => {
  it("are skipped only when the commit passed ci.yml on master", () => {
    const workflow = readWorkflow("release.yml");
    expect(workflow).toContain('decision="$(node scripts/release/master-gates.mjs "$(git rev-parse HEAD)")"');
    expect(workflow).toContain("if: github.ref_type == 'tag' && steps.master-gates.outputs.decision != 'passed'");
  });

  // A master push tests what changed since the newest green master commit, or takes over its pull request's green run
  // of the identical tree on that commit (scripts/ci/tested-base.mjs, tests/repo/ci-tested-base.test.ts); the whole
  // suite runs on master once a day. So a green master run still means a tested tree.
  it("are the ones ci.yml runs on a push to master, counted from the newest green master commit", () => {
    const ci = readWorkflow("ci.yml");
    expect(ci).toMatch(/on:\n {2}push:\n {4}branches: \[master\]/);
    expect(ci).toContain("CI_REUSE_WORKFLOW: ci.yml");
    expect(ci).toContain("TEST_PATHS: ${{ needs.changes.outputs.test-paths }}");
    expect(ci).toMatch(/schedule:\n {4}- cron: /);
    expect(ci).toContain("- run: npm run typecheck");
    expect(ci).toContain("- run: npm run lint");
  });
});
