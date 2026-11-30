import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const linkFailure: { error: unknown } = vi.hoisted(() => ({ error: null }));

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  return {
    ...fs,
    linkSync: (from: string, to: string) => {
      // The test throws what a file system would, including a value that is not an error.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      if (linkFailure.error !== null) throw linkFailure.error;
      fs.linkSync(from, to);
    },
  };
});

import { getNormalizedCacheKey, getNormalizedCachePath, restoreNormalizedClip, storeNormalizedClip, type NormalizedCacheKeyParts } from "./normalize-cache.js";

const PARTS: NormalizedCacheKeyParts = { version: 2, sha256: "a".repeat(64), trim: { start: 0, end: null }, fit: "auto", frame: { width: 1080, height: 1920 } };

describe("getNormalizedCacheKey", () => {
  it("names the same source and settings with the same 32 hex digits", () => {
    expect(getNormalizedCacheKey(PARTS)).toMatch(/^[0-9a-f]{32}$/);
    expect(getNormalizedCacheKey({ ...PARTS, trim: { start: 0, end: null } })).toBe(getNormalizedCacheKey(PARTS));
  });

  it("changes with every part that changes the normalized picture", () => {
    const key = getNormalizedCacheKey(PARTS);
    const changed = [
      { ...PARTS, version: 3 },
      { ...PARTS, sha256: "b".repeat(64) },
      { ...PARTS, trim: { start: 1, end: null } },
      { ...PARTS, trim: { start: 0, end: 5 } },
      { ...PARTS, fit: "blur" as const },
      { ...PARTS, frame: { width: 540, height: 960 } },
    ].map((parts) => getNormalizedCacheKey(parts));
    expect(new Set([key, ...changed]).size).toBe(7);
  });

  it("ignores anything else a frame object carries", () => {
    const frame = { width: 1080, height: 1920, extra: 1 } as NormalizedCacheKeyParts["frame"];
    expect(getNormalizedCacheKey({ ...PARTS, frame })).toBe(getNormalizedCacheKey(PARTS));
  });
});

describe("the shared normalized clips", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "normalize-cache-"));
  });

  afterEach(() => {
    linkFailure.error = null;
    rmSync(dir, { recursive: true, force: true });
  });

  it("names an entry by its key in the folder", () => {
    expect(getNormalizedCachePath("/cache/clip-1", "0123")).toBe(join("/cache/clip-1", "0123.normalized.mp4"));
  });

  it("restores nothing when the cache has no entry", () => {
    const output = join(dir, "build", "clips", "talk.mp4");
    expect(restoreNormalizedClip(join(dir, "cache", "missing.normalized.mp4"), output)).toBe(false);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("stores a clip as one file shared with the build (a hard link) and restores it into another build", () => {
    const file = join(dir, "build-1", "talk.mp4");
    mkdirSync(join(dir, "build-1"));
    writeFileSync(file, "normalized");
    const entry = join(dir, "cache", "key.normalized.mp4");
    storeNormalizedClip(file, entry);
    expect(statSync(entry).ino).toBe(statSync(file).ino);
    expect(readdirSync(join(dir, "cache"))).toEqual(["key.normalized.mp4"]);

    const output = join(dir, "build-2", "clips", "talk.mp4");
    expect(restoreNormalizedClip(entry, output)).toBe(true);
    expect(readFileSync(output, "utf8")).toBe("normalized");
    expect(statSync(output).ino).toBe(statSync(entry).ino);
  });

  it("replaces an older file at the output and an older entry", () => {
    const first = join(dir, "first.mp4");
    const second = join(dir, "second.mp4");
    writeFileSync(first, "first");
    writeFileSync(second, "second");
    const entry = join(dir, "cache", "key.normalized.mp4");
    storeNormalizedClip(first, entry);
    storeNormalizedClip(second, entry);
    expect(readFileSync(entry, "utf8")).toBe("second");
    const output = join(dir, "out.mp4");
    writeFileSync(output, "stale");
    restoreNormalizedClip(entry, output);
    expect(readFileSync(output, "utf8")).toBe("second");
    expect(readFileSync(first, "utf8")).toBe("first");
  });

  it.each(["EXDEV", "EPERM", "ENOTSUP"])("copies where the file system refuses a hard link (%s)", (code) => {
    linkFailure.error = Object.assign(new Error("link refused"), { code });
    const file = join(dir, "talk.mp4");
    writeFileSync(file, "normalized");
    const entry = join(dir, "cache", "key.normalized.mp4");
    storeNormalizedClip(file, entry);
    expect(readFileSync(entry, "utf8")).toBe("normalized");
    expect(statSync(entry).ino).not.toBe(statSync(file).ino);
    const output = join(dir, "build", "talk.mp4");
    expect(restoreNormalizedClip(entry, output)).toBe(true);
    expect(readFileSync(output, "utf8")).toBe("normalized");
  });

  it.each([Object.assign(new Error("no access"), { code: "EACCES" }), new Error("no code"), "not an error"])("lets any other link failure through and leaves no partial entry (%s)", (error) => {
    linkFailure.error = error;
    const file = join(dir, "talk.mp4");
    writeFileSync(file, "normalized");
    const entry = join(dir, "cache", "key.normalized.mp4");
    expect(() => {
      storeNormalizedClip(file, entry);
    }).toThrow();
    expect(readdirSync(join(dir, "cache"))).toEqual([]);
  });
});
