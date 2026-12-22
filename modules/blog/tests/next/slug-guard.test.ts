// A path segment that cannot be a slug is answered as "no text" before the cached read, so it costs no
// query and no data cache entry. `next/cache` is replaced by a fake that records each cached read.
import { getTextBySlug } from "@softure-ai/blog/next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConfig } from "../support.js";

const reads = vi.hoisted(() => ({ bySlug: [] as string[] }));

vi.mock("next/cache", () => ({
  unstable_cache: (_read: unknown, keys: readonly string[]) => (slug: string) => {
    if (keys[1] === "by-slug") reads.bySlug.push(slug);
    return Promise.resolve(null);
  },
}));

const config = createConfig();

beforeEach(() => {
  reads.bySlug = [];
});

describe("getTextBySlug", () => {
  it.each([
    ["a very long segment", "a".repeat(5000)],
    ["a relative path", "../x"],
    ["upper case", "Index-Funds"],
    ["a kebab segment over 100 characters", `${"a".repeat(50)}-${"b".repeat(50)}`],
    ["an empty segment", ""],
  ])("returns null for %s without a read", async (_name, slug) => {
    await expect(getTextBySlug(config, slug)).resolves.toBeNull();
    expect(reads.bySlug).toEqual([]);
  });

  it("reads a slug through the cache", async () => {
    const longest = "a".repeat(100);
    await getTextBySlug(config, "index-funds");
    await getTextBySlug(config, longest);
    expect(reads.bySlug).toEqual(["index-funds", longest]);
  });
});
