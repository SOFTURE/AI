// The browser hooks stay light: a client bundle of `@softure-ai/jobs/react` carries only zod's mini checks, never the
// whole of zod (its classic API and every locale, about 85 KB gzip), and the browser's schemas accept exactly what the
// server's progress schema accepts.
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { build, type Metafile } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { browserJobProgressSchema, jobsChangeSchema, ownJobStatusSchema } from "../src/react/job-status-schema.js";
import { jobProgressSchema } from "../src/progress.js";

/** The hooks' bundle (React external) measured 8.6 KB gzip with zod/mini, 94.7 KB with full zod. */
const MAX_GZIP_BYTES = 12_000;

let code = "";
let inputs: string[] = [];

beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../src/react/index.ts", import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    platform: "browser",
    external: ["react"],
    conditions: ["@softure-ai/source"],
    metafile: true,
    logLevel: "silent",
  });
  code = result.outputFiles[0]?.text ?? "";
  const metafile: Metafile = result.metafile;
  // Only the files that put code into the bundle: the metafile also lists files tree-shaking dropped whole.
  inputs = Object.values(metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs)
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([path]) => path),
  );
});

describe("the browser bundle of @softure-ai/jobs/react", () => {
  it("is built from the hooks and zod's mini checks", () => {
    expect(inputs.some((input) => input.endsWith("src/react/use-job-status.ts"))).toBe(true);
    expect(inputs.some((input) => input.includes("zod/v4/mini/"))).toBe(true);
  });

  it("carries neither zod's classic API nor its locales", () => {
    expect(inputs.filter((input) => input.includes("zod/v4/classic/") || input.includes("zod/v4/locales/"))).toEqual([]);
    expect(code).not.toContain('"ZodObject"');
  });

  it("carries no server code of the module", () => {
    expect(inputs.filter((input) => /modules\/jobs\/src\/(server|worker|workers|next|ui|progress|summary|options)/.test(input))).toEqual([]);
  });

  it("stays under its gzip budget", () => {
    expect(gzipSync(code).byteLength).toBeLessThan(MAX_GZIP_BYTES);
  });
});

describe("the browser's schemas", () => {
  const progressSamples: readonly unknown[] = [
    { step: "render.encode" },
    { step: "render.encode", done: 0, total: 10, code: "render.waiting" },
    { step: "render.encode", done: Number.MAX_SAFE_INTEGER },
    { step: "Render" },
    { step: "" },
    { step: "a".repeat(64) },
    { step: "a".repeat(63) },
    { step: "render", done: -1 },
    { step: "render", done: 1.5 },
    { step: "render", total: Number.MAX_SAFE_INTEGER + 2 },
    { step: "render", code: "Bad Code" },
    { step: "render", extra: 1 },
    { done: 1 },
    null,
    "render",
  ];

  it("accept the same progress as the server's schema", () => {
    const browser = progressSamples.map((sample) => browserJobProgressSchema.safeParse(sample).success);
    const server = progressSamples.map((sample) => jobProgressSchema.safeParse(sample).success);
    expect(browser).toEqual(server);
    expect(browser).toEqual([true, true, true, false, false, false, true, false, false, false, false, false, false, false, false]);
  });

  const status = {
    id: "job-1",
    queue: "render",
    status: "running",
    progress: { step: "render.encode", done: 1, total: 2 },
    progressAt: "2026-12-14T10:00:00.000Z",
    resultRef: null,
    failureCode: null,
    cancelRequestedAt: null,
    createdAt: "2026-12-14T09:59:00.000+01:00",
    updatedAt: "2026-12-14T10:00:00.000Z",
    finishedAt: null,
  };

  it("read a job's status and refuse a malformed one", () => {
    expect(ownJobStatusSchema.safeParse(status).success).toBe(true);
    expect(ownJobStatusSchema.safeParse({ ...status, status: "paused" }).success).toBe(false);
    expect(ownJobStatusSchema.safeParse({ ...status, createdAt: "yesterday" }).success).toBe(false);
    expect(ownJobStatusSchema.safeParse({ ...status, progress: { step: "Bad" } }).success).toBe(false);
  });

  it("read a change and refuse a negative or fractional count", () => {
    expect(jobsChangeSchema.safeParse({ version: "v1", active: 0 }).success).toBe(true);
    expect(jobsChangeSchema.safeParse({ version: "v1", active: -1 }).success).toBe(false);
    expect(jobsChangeSchema.safeParse({ version: "v1", active: 0.5 }).success).toBe(false);
    expect(jobsChangeSchema.safeParse({ version: 1, active: 0 }).success).toBe(false);
  });
});
