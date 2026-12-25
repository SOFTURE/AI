import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentHash, memoizeByContent } from "@softure-ai/core";

/** The canonical form of the reference implementation in #2046, hashed with `node:crypto`. */
function referenceHash(value: unknown): string {
  return createHash("sha256").update(referenceCanonical(value, new Set())).digest("hex");
}

function referenceCanonical(value: unknown, path: Set<object>): string {
  switch (typeof value) {
    case "undefined":
      return "u";
    case "boolean":
      return value ? "t" : "f";
    case "number":
      return `n${Object.is(value, -0) ? "-0" : String(value)}`;
    case "bigint":
      return `b${String(value)}`;
    case "string":
      return JSON.stringify(value);
    case "object": {
      if (value === null) return "null";
      if (value instanceof Date) return `d${String(value.getTime())}`;
      path.add(value);
      const canonical = Array.isArray(value)
        ? `[${value.map((item: unknown) => referenceCanonical(item, path)).join(",")}]`
        : `{${Object.keys(value)
            .sort()
            .map((name) => `${JSON.stringify(name)}:${referenceCanonical((value as Record<string, unknown>)[name], path)}`)
            .join(",")}}`;
      path.delete(value);
      return canonical;
    }
    default:
      throw new TypeError("reference: unsupported");
  }
}

describe("contentHash", () => {
  it("names equal content built apart with one hash, whatever the key order", () => {
    const first = { owner: "o-1", day: new Date(Date.UTC(2026, 11, 25)), input: { b: [1, 2], a: "x" } };
    const second = { input: { a: "x", b: [1, 2] }, day: new Date(Date.UTC(2026, 11, 25)), owner: "o-1" };
    expect(contentHash(first)).toBe(contentHash(second));
    expect(contentHash(first)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("tells apart values JSON would merge", () => {
    const values: unknown[] = [1, "1", true, "true", null, "null", undefined, NaN, -0, 0, [], {}, [undefined], [null], { a: undefined }, 1n];
    const hashes = new Set(values.map((value) => contentHash(value)));
    expect(hashes.size).toBe(values.length);
  });

  it("changes when the order of an array changes", () => {
    expect(contentHash([1, 2])).not.toBe(contentHash([2, 1]));
  });

  it("equals SHA-256 over the canonical form of the reference implementation", () => {
    const samples: unknown[] = [
      "",
      "abc",
      "a".repeat(53),
      "a".repeat(54),
      "a".repeat(55),
      "a".repeat(62),
      "a".repeat(63),
      "a".repeat(64),
      "a".repeat(1000),
      "Grüße, 東京 🚀",
      "\ud800 lone surrogate",
      { list: Array.from({ length: 500 }, (_, index) => ({ index, label: `row ${String(index)}`, ok: index % 2 === 0 })) },
      [new Date(0), -0, 0, NaN, Infinity, -Infinity, 12345678901234567890n, null, undefined, false],
      Object.assign(Object.create(null) as object, { b: 1, a: 2 }),
    ];
    for (const sample of samples) expect(contentHash(sample)).toBe(referenceHash(sample));
  });

  it("knows the SHA-256 of a well-known input", () => {
    // The canonical form of the string "abc" is the JSON string `"abc"` (5 bytes).
    expect(contentHash("abc")).toBe(createHash("sha256").update('"abc"').digest("hex"));
    expect(contentHash("abc")).toBe("6cc43f858fbb763301637b5af970e2a46b46f461f27e5a0f41e009c59b827b25");
  });

  it("throws a TypeError on a value with no content", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(() => contentHash(() => 1)).toThrow(new TypeError("contentHash: the value holds a function, which has no content key"));
    expect(() => contentHash(Symbol("s"))).toThrow(TypeError);
    expect(() => contentHash({ map: new Map() })).toThrow(new TypeError("contentHash: the value holds a Map, which has no content key"));
    expect(() => contentHash([new (class Point {})()])).toThrow(new TypeError("contentHash: the value holds a Point, which has no content key"));
    expect(() => contentHash(cycle)).toThrow(new TypeError("contentHash: the value holds a cycle"));
  });

  it("allows the same object twice when it is not a cycle", () => {
    const shared = { a: 1 };
    expect(contentHash([shared, shared])).toBe(contentHash([{ a: 1 }, { a: 1 }]));
  });

  it("leaves the errors of memoizeByContent as they were", () => {
    const memoized = memoizeByContent((value: unknown) => value, { max: 1 });
    expect(() => memoized(() => 1)).toThrow(new TypeError("memoizeByContent: an argument holds a function, which has no content key"));
    expect(() => memoized(new Map())).toThrow(new TypeError("memoizeByContent: an argument holds a Map, which has no content key"));
  });
});
