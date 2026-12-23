// @ts-check
// Bundles the command line bins of the package in the current folder: `node ../../scripts/bundle-cli.mjs`, run by the
// package's `build` after `tsc`.
//
// Each `bin` of the manifest (`./dist/<path>.js`) is rebuilt in place from its source (`src/<path>.ts`) with every
// dependency inlined, from this repository's lockfile. A CLI run through `npx --package=<name>@<version>` then executes
// exactly the code of that version: the dependencies npx still installs are never loaded (issue #1971). The only
// imports left are Node built-ins and the optional database drivers production does not load; any other import fails
// the build.
import { readFileSync, rmSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** Optional drivers a CLI loads only for a URL scheme production never uses (`pglite://`, native pg). */
export const OPTIONAL_EXTERNALS = ["pg-native", "@electric-sql/pglite"];

/** CommonJS dependencies inside an ES module bundle call `require`; this gives them Node's. */
const REQUIRE_BANNER =
  'import { createRequire as __softureCreateRequire } from "node:module"; const require = __softureCreateRequire(import.meta.url);';

const BUILTINS = new Set(builtinModules);

/**
 * Whether an import a bundle kept outside may stay there: a Node built-in or an optional driver.
 * @param {string} path
 * @returns {boolean}
 */
export function isAllowedExternal(path) {
  if (path.startsWith("node:")) return true;
  if (BUILTINS.has(path)) return true;
  return OPTIONAL_EXTERNALS.some((name) => path === name || path.startsWith(`${name}/`));
}

/**
 * The imports of a bundle's metafile that are neither built-ins nor optional drivers.
 * @param {import("esbuild").Metafile} metafile
 * @returns {string[]}
 */
export function findUnexpectedExternals(metafile) {
  /** @type {Set<string>} */
  const found = new Set();
  for (const output of Object.values(metafile.outputs)) {
    for (const entry of output.imports) {
      if (entry.external && !isAllowedExternal(entry.path)) found.add(entry.path);
    }
  }
  return [...found].sort();
}

/**
 * The source file of a bin: `./dist/cli/main.js` → `src/cli/main.ts`.
 * @param {string} binPath
 * @returns {string}
 */
export function getBinSource(binPath) {
  const match = /^(?:\.\/)?dist\/(.+)\.js$/.exec(binPath);
  if (!match) throw new Error(`Bundling bin ${binPath}: expected ./dist/<path>.js`);
  return `src/${match[1]}.ts`;
}

/**
 * Bundles one entry into one self-contained ES module file and fails on an unexpected import.
 * @param {{ entry: string, outfile: string }} input absolute paths
 */
export async function bundleCli({ entry, outfile }) {
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    // Workspace packages resolve to their sources, so the bundle needs no other package built first.
    conditions: ["@softure-ai/source"],
    external: OPTIONAL_EXTERNALS,
    banner: { js: REQUIRE_BANNER },
    metafile: true,
    logLevel: "warning",
  });
  const unexpected = findUnexpectedExternals(result.metafile);
  if (unexpected.length > 0) {
    throw new Error(`Bundling ${entry}: the bundle still imports ${unexpected.join(", ")}`);
  }
}

/**
 * Bundles every bin of the package in `packageDir` over its `tsc` output and removes the source map tsc left for it.
 * @param {string} packageDir absolute path
 * @returns {Promise<string[]>} the bins bundled
 */
export async function bundlePackageBins(packageDir) {
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  const manifest = /** @type {{ bin?: Record<string, string> | string }} */ (parsed);
  const bins = typeof manifest.bin === "string" ? [manifest.bin] : Object.values(manifest.bin ?? {});
  if (bins.length === 0) throw new Error(`Bundling ${packageDir}: the manifest has no bin`);
  for (const bin of bins) {
    const outfile = join(packageDir, bin);
    await bundleCli({ entry: join(packageDir, getBinSource(bin)), outfile });
    rmSync(`${outfile}.map`, { force: true });
  }
  return bins;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bins = await bundlePackageBins(process.cwd());
  console.log(`bundled ${bins.join(", ")}`);
}
