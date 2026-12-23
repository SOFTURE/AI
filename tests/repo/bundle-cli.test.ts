// The deploy and backup bins are self-contained bundles (issue #1971): `npx --package=<name>@<version>` then runs
// exactly the code of that version, built from this repository's lockfile, whatever versions npx resolves for the
// dependency ranges it still installs. The bundles are built here from the sources into a folder with no node_modules.
import { execFileSync } from "node:child_process";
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

const CLI_PACKAGES = [
  { dir: "tools/deploy", bin: "softure-deploy", usage: "Usage: softure-deploy <command>" },
  { dir: "modules/backup", bin: "softure-backup", usage: "usage: softure-backup <command>" },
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

describe("the deploy and backup bins", () => {
  const outDir = mkdtempSync(join(tmpdir(), "softure-bundle-cli-"));
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  for (const { dir, bin, usage } of CLI_PACKAGES) {
    it(`${bin} bundles from its sources and runs without node_modules`, async () => {
      const manifest = JSON.parse(readFileSync(join(REPO_ROOT, dir, "package.json"), "utf8")) as {
        bin: Record<string, string>;
        scripts: { build: string };
      };
      expect(manifest.scripts.build).toBe("tsc -p tsconfig.build.json && node ../../scripts/bundle-cli.mjs");
      const binPath = manifest.bin[bin] ?? "";
      const outfile = join(outDir, bin, "main.js");
      await bundleCli({ entry: join(REPO_ROOT, dir, getBinSource(binPath)), outfile });
      const output = execFileSync(process.execPath, [outfile, "help"], { cwd: outDir, encoding: "utf8" });
      expect(output).toContain(usage);
    }, 60_000);
  }
});
