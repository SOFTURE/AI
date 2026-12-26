// The deploy, backup and ci-usage bins are self-contained bundles (issues #1971, #2041): `npx --package=<name>@<version>` then runs
// exactly the code of that version, built from this repository's lockfile, whatever versions npx resolves for the
// dependency ranges it still installs. The bundles are built here from the sources into a folder with no node_modules.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  bundleCli,
  findUnexpectedExternals,
  getBinSource,
  isAllowedExternal,
} from "../../scripts/bundle-cli.mjs";
import { REPO_ROOT } from "./repo-files.js";

// `args` prints the usage: `help` for deploy and backup, no command at all for ci-usage (usage on stderr, exit 1).
const CLI_PACKAGES = [
  { dir: "tools/deploy", bin: "softure-deploy", args: ["help"], usage: "Usage: softure-deploy <command>" },
  { dir: "modules/backup", bin: "softure-backup", args: ["help"], usage: "usage: softure-backup <command>" },
  { dir: "tools/ci-usage", bin: "softure-ci-usage", args: [], usage: "Usage:\n  softure-ci-usage report" },
];

describe("bundle-cli helpers", () => {
  it("allows Node built-ins and the optional drivers, nothing else", () => {
    expect(["node:fs", "fs", "util/types", "pg-native", "@electric-sql/pglite", "@electric-sql/pglite/vector"].every(isAllowedExternal)).toBe(true);
    expect(["pg", "zod", "@electric-sql/pglite-tools", "pg-native-extra"].some(isAllowedExternal)).toBe(false);
  });

  it("names every unexpected import of a metafile once, sorted", () => {
    const metafile = {
      inputs: {},
      outputs: {
        "a.js": {
          bytes: 1,
          inputs: {},
          exports: [],
          imports: [
            { path: "zod", kind: "import-statement" as const, external: true },
            { path: "node:fs", kind: "import-statement" as const, external: true },
            { path: "pg", kind: "require-call" as const, external: true },
            { path: "zod", kind: "dynamic-import" as const, external: true },
            { path: "./chunk.js", kind: "import-statement" as const },
          ],
        },
      },
    };
    expect(findUnexpectedExternals(metafile)).toEqual(["pg", "zod"]);
  });

  it("maps a bin to its source and refuses a bin outside dist", () => {
    expect(getBinSource("./dist/cli/main.js")).toBe("src/cli/main.ts");
    expect(getBinSource("dist/bin.js")).toBe("src/bin.ts");
    expect(() => getBinSource("./bin/cli.js")).toThrow("expected ./dist/<path>.js");
  });
});

describe("the deploy, backup and ci-usage bins", () => {
  const outDir = mkdtempSync(join(tmpdir(), "softure-bundle-cli-"));
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  for (const { dir, bin, args, usage } of CLI_PACKAGES) {
    it(`${bin} bundles from its sources and runs without node_modules`, async () => {
      const manifest = JSON.parse(readFileSync(join(REPO_ROOT, dir, "package.json"), "utf8")) as {
        bin: Record<string, string>;
        scripts: { build: string };
      };
      // The bundle follows tsc; a package may run its own step after it (deploy stamps its release commit).
      expect(manifest.scripts.build).toMatch(/^tsc -p tsconfig\.build\.json && node \.\.\/\.\.\/scripts\/bundle-cli\.mjs(?: && |$)/);
      const binPath = manifest.bin[bin] ?? "";
      const outfile = join(outDir, bin, "main.js");
      await bundleCli({ entry: join(REPO_ROOT, dir, getBinSource(binPath)), outfile });
      const run = spawnSync(process.execPath, [outfile, ...args], { cwd: outDir, encoding: "utf8" });
      expect(run.error).toBeUndefined();
      expect(`${run.stdout}${run.stderr}`).toContain(usage);
    }, 60_000);
  }
});
