import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import * as og from "../../src/og/index.js";
import * as info from "../../src/og/info.js";

const SRC = join(import.meta.dirname, "..", "..", "src");

/** The packages a read-only server must not load: the layout engine, the rasteriser, the encoder, the browser. */
const HEAVY_PACKAGES = ["satori", "@resvg/resvg-js", "jpeg-js", "playwright", "hyperframes"];

/**
 * Imports `entry` in a fresh Node process (tsx, the source condition) with a resolve hook that records every module
 * resolved, ES modules and `require` alike, and answers the URLs.
 */
function listLoadedModules(entry: string): string[] {
  const probe = [
    'import { registerHooks } from "node:module";',
    "const seen = [];",
    "registerHooks({ resolve(specifier, context, next) { const resolved = next(specifier, context); seen.push(resolved.url); return resolved; } });",
    "await import(process.argv[1]);",
    "process.stdout.write(JSON.stringify(seen));",
  ].join("\n");
  const result = spawnSync(process.execPath, ["--conditions=@softure-ai/source", "--import", "tsx", "--input-type=module", "--eval", probe, pathToFileURL(entry).href], {
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.status !== 0) throw new Error(`importing ${entry} failed: ${result.stderr}`);
  return JSON.parse(result.stdout) as string[];
}

const findHeavy = (urls: string[]) => HEAVY_PACKAGES.filter((name) => urls.some((url) => url.includes(`/node_modules/${name}/`)));

describe("@softure-ai/marketing-kit/og/info (#2110)", () => {
  it("loads neither satori nor resvg, jpeg-js, Playwright or hyperframes", () => {
    const loaded = listLoadedModules(join(SRC, "og", "info.ts"));
    expect(loaded.some((url) => url.endsWith("/src/og/photo.ts"))).toBe(true);
    expect(findHeavy(loaded)).toEqual([]);
  });

  it("sees satori and resvg behind /og, so the probe works", () => {
    expect(findHeavy(listLoadedModules(join(SRC, "og", "index.ts")))).toEqual(expect.arrayContaining(["satori", "@resvg/resvg-js"]));
  });

  it("hands out the same values as /og for every name it exports", () => {
    const names = Object.keys(info);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect([name, (og as Record<string, unknown>)[name]]).toEqual([name, (info as Record<string, unknown>)[name]]);
    expect(info.readPhotoInfo).toBe(og.readPhotoInfo);
    expect(info.isPointUnderCoverText).toBe(og.isPointUnderCoverText);
    expect(info.PHOTO_COVER_SIZE).toBe(og.PHOTO_COVER_SIZE);
  });
});
