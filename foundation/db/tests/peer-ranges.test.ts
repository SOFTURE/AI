import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Manifest {
  version: string;
  peerDependencies?: Record<string, string>;
}

const PGLITE = "@electric-sql/pglite";

function readManifest(url: URL): Manifest {
  return JSON.parse(readFileSync(url, "utf8")) as Manifest;
}

// The package does not export its package.json, so it is read from the workspace root's node_modules.
function readInstalledVersion(name: string): string {
  return readManifest(new URL(`../../../node_modules/${name}/package.json`, import.meta.url)).version;
}

function parseVersion(version: string): [number, number, number] {
  const [major = Number.NaN, minor = Number.NaN, patch = Number.NaN] = version.split("-")[0]?.split(".").map(Number) ?? [];
  return [major, minor, patch];
}

// Only caret ranges joined by "||" appear in this manifest; anything else fails the test instead of passing silently.
function isAdmittedByCaret(range: string, version: string): boolean {
  const [major, minor, patch] = parseVersion(version);
  return range.split("||").some((part) => {
    const match = /^\s*\^(\d+)\.(\d+)\.(\d+)\s*$/.exec(part);
    if (match === null) throw new Error(`isAdmittedByCaret: unsupported range part "${part}"`);
    const [low, lowMinor, lowPatch] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (major !== low) return false;
    if (low > 0) return minor > lowMinor || (minor === lowMinor && patch >= lowPatch);
    return minor === lowMinor && patch >= lowPatch;
  });
}

describe("@softure-ai/db peer ranges", () => {
  const manifest = readManifest(new URL("../package.json", import.meta.url));
  const range = manifest.peerDependencies?.[PGLITE] ?? "";

  it.each(["0.5.0", "0.5.17", "0.6.0", "0.6.3"])(`admits ${PGLITE} %s, so apps on either line install`, (version) => {
    expect(isAdmittedByCaret(range, version)).toBe(true);
  });

  it(`admits the ${PGLITE} version the package is tested on`, () => {
    expect(isAdmittedByCaret(range, readInstalledVersion(PGLITE))).toBe(true);
  });

  it(`does not admit an untested ${PGLITE} line`, () => {
    expect(isAdmittedByCaret(range, "0.7.0")).toBe(false);
  });
});
