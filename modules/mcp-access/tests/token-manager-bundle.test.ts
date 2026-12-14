// The token manager stays light in the browser: a client bundle of it carries no zod (the options' schemas stay on the
// server) and no server code of the module.
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_PRESENTED_TOKEN_LENGTH, MAX_TOKEN_NAME_LENGTH } from "../src/options.js";

/** The token manager's bundle (React and @softure-ai/ui external) measured 3.1 KB gzip without zod, 97.4 KB with it. */
const MAX_GZIP_BYTES = 6_000;

let code = "";
let inputs: string[] = [];

beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../src/ui/token-manager.tsx", import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    external: ["react", "react-dom", "@softure-ai/ui"],
    conditions: ["@softure-ai/source"],
    metafile: true,
    logLevel: "silent",
  });
  code = result.outputFiles[0]?.text ?? "";
  // Only the files that put code into the bundle: the metafile also lists files tree-shaking dropped whole.
  inputs = Object.values(result.metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs)
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([path]) => path),
  );
});

describe("the browser bundle of the token manager", () => {
  it("is built from the token manager, with its name limit", () => {
    expect(inputs.some((input) => input.endsWith("src/ui/token-manager.tsx"))).toBe(true);
    expect(code).toContain("maxLength:60");
  });

  it("carries no zod and no server code of the module", () => {
    expect(inputs.filter((input) => input.includes("node_modules/zod/"))).toEqual([]);
    expect(inputs.filter((input) => /modules\/mcp-access\/src\/(options|server|next)/.test(input))).toEqual([]);
  });

  it("stays under its gzip budget", () => {
    expect(gzipSync(code).byteLength).toBeLessThan(MAX_GZIP_BYTES);
  });
});

describe("the limits", () => {
  it("keep their values and their exports from the options", () => {
    expect([MAX_TOKEN_NAME_LENGTH, MAX_PRESENTED_TOKEN_LENGTH]).toEqual([60, 512]);
  });
});
