import { describe, expect, it } from "vitest";
import { findUnpinnedNpx } from "./pinned-npx.js";

describe("findUnpinnedNpx", () => {
  it("flags a bare tool, a range and a dist-tag, with its line", () => {
    const text = [
      "steps:",
      "  - run: npx wrangler deploy",
      "  - run: npx --yes tsx scripts/migrate.ts",
      "  - run: npx --yes --ignore-scripts --package=@softure-ai/deploy@^0.7.0 softure-deploy verify",
      "  - run: npx --yes --ignore-scripts esbuild@latest app.ts",
    ].join("\n");

    expect(findUnpinnedNpx(text)).toEqual([
      { line: 2, command: "npx wrangler deploy", reason: "unpinned" },
      { line: 3, command: "npx --yes tsx scripts/migrate.ts", reason: "unpinned" },
      {
        line: 4,
        command: "npx --yes --ignore-scripts --package=@softure-ai/deploy@^0.7.0 softure-deploy verify",
        reason: "unpinned",
      },
      { line: 5, command: "npx --yes --ignore-scripts esbuild@latest app.ts", reason: "unpinned" },
    ]);
  });

  it("flags a pinned install that may run install scripts", () => {
    const text = 'npx --yes "--package=@softure-ai/deploy@$DEPLOY_CLI_VERSION" softure-deploy verify "$APP_URL"';

    expect(findUnpinnedNpx(text)).toEqual([
      {
        line: 1,
        command: 'npx --yes --package=@softure-ai/deploy@$DEPLOY_CLI_VERSION softure-deploy verify $APP_URL',
        reason: "install-scripts",
      },
    ]);
  });

  it("accepts --no-install, exact versions, placeholders and version variables with --ignore-scripts", () => {
    const text = [
      "    default: npx --no-install wrangler",
      "RUN npx --no-install softure migrate --export-migrations ./m && npx --yes --ignore-scripts esbuild@0.28.2 a.ts",
      '  npx --yes --ignore-scripts "--package=@softure-ai/deploy@$DEPLOY_CLI_VERSION" softure-deploy verify',
      "  npx --yes --ignore-scripts --package @softure-ai/backup@{{backupCliVersion}} softure-backup verify",
      '    npx --yes --ignore-scripts "$DEPLOY_CLI" "$@"',
      "  static-command: npx --no next typegen && npx --no-install tsc --noEmit",
      '  npx --yes --ignore-scripts --package="@softure-ai/backup@$BACKUP_CLI_VERSION" softure-backup "${args[@]}"',
      "  command -v node > /dev/null && command -v npx > /dev/null",
    ].join("\n");

    expect(findUnpinnedNpx(text)).toEqual([]);
  });

  it("reads every npx of a line and skips comment lines", () => {
    const text = [
      "# npx wrangler is what the default runs",
      "// `npx opennextjs-cloudflare build` writes .open-next",
      "run: npx --no-install a && npx b",
    ].join("\n");

    expect(findUnpinnedNpx(text)).toEqual([{ line: 3, command: "npx b", reason: "unpinned" }]);
  });

  it("returns nothing for a file without npx", () => {
    expect(findUnpinnedNpx("")).toEqual([]);
    expect(findUnpinnedNpx("run: npm ci && npm test")).toEqual([]);
  });
});
