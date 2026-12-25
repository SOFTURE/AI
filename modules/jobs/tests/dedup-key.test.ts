// Dedup keys built from lists: readable while they fit, hashed when they would pass 200 characters.
import { createHash } from "node:crypto";
import { buildDedupKey, enqueueJob, hashDedupValue, MAX_DEDUP_KEY_LENGTH } from "@softure-ai/jobs/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestJobs, type TestJobs } from "./support.js";

const UUID = "4f6b2a8e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `${UUID.slice(0, -2)}${String(index).padStart(2, "0")}`);

describe("buildDedupKey", () => {
  it("joins the prefix and the parts with ':' while the key fits", () => {
    expect(buildDedupKey("add-clips", [UUID, "c1,c2,c3"])).toBe(`add-clips:${UUID}:c1,c2,c3`);
  });

  it("answers the prefix alone without parts", () => {
    expect(buildDedupKey("schedule", [])).toBe("schedule");
  });

  it("writes numbers as they print", () => {
    expect(buildDedupKey("voice", [UUID, 0.5, 2])).toBe(`voice:${UUID}:0.5:2`);
  });

  it("keeps a key of exactly 200 characters readable", () => {
    const part = "a".repeat(MAX_DEDUP_KEY_LENGTH - "p:".length);
    expect(buildDedupKey("p", [part])).toBe(`p:${part}`);
    expect(buildDedupKey("p", [part])).toHaveLength(200);
  });

  it("hashes the parts as JSON once the key would pass 200 characters", () => {
    const part = "a".repeat(MAX_DEDUP_KEY_LENGTH - "p:".length + 1);
    expect(buildDedupKey("p", [part])).toBe(`p:${sha256(JSON.stringify([part]))}`);
  });

  it("keeps a key of twenty uuids within 200 characters", () => {
    const key = buildDedupKey("voiceover-recordings", [UUID, ...ids(20), 0.4]);
    expect(key).toBe(`voiceover-recordings:${sha256(JSON.stringify([UUID, ...ids(20), 0.4]))}`);
    expect(key).toHaveLength("voiceover-recordings:".length + 64);
  });

  it("gives the same key for the same parts and another key for another order", () => {
    const parts = [UUID, ...ids(10)];
    const reversed = [UUID, ...ids(10).reverse()];
    expect(buildDedupKey("join", parts)).toBe(buildDedupKey("join", [...parts]));
    expect(buildDedupKey("join", reversed)).not.toBe(buildDedupKey("join", parts));
  });

  it("tells a number from the same digits as text once hashed", () => {
    const long = "x".repeat(MAX_DEDUP_KEY_LENGTH);
    expect(buildDedupKey("p", [long, 1])).not.toBe(buildDedupKey("p", [long, "1"]));
  });

  it("takes a prefix of 135 characters, the most that leaves room for a hash", () => {
    const prefix = "p".repeat(135);
    expect(buildDedupKey(prefix, ["x".repeat(200)])).toHaveLength(200);
  });

  it("refuses an empty prefix or one over 135 characters", () => {
    expect(() => buildDedupKey("", [UUID])).toThrow(new RangeError("@softure-ai/jobs: a dedup key prefix must have 1 to 135 characters"));
    expect(() => buildDedupKey("p".repeat(136), [UUID])).toThrow(RangeError);
  });

  it("keeps a key within a smaller maxLength, readable while it fits", () => {
    expect(buildDedupKey("add-clips", [UUID, "c2"], { maxLength: 150 })).toBe(`add-clips:${UUID}:c2`);
    const parts = [UUID, "c".repeat(150 - `add-clips:${UUID}:`.length + 1)];
    expect(buildDedupKey("add-clips", parts, { maxLength: 150 })).toBe(`add-clips:${sha256(JSON.stringify(parts))}`);
    expect(buildDedupKey("add-clips", parts)).toBe(`add-clips:${parts.join(":")}`);
  });

  it("refuses a maxLength out of range or not whole", () => {
    for (const maxLength of [0, 201, 150.5]) {
      expect(() => buildDedupKey("p", [UUID], { maxLength })).toThrow(new RangeError("@softure-ai/jobs: a dedup key maxLength must be an integer from 1 to 200"));
    }
  });

  it("refuses a prefix that leaves no room for the hash under maxLength", () => {
    expect(() => buildDedupKey("p".repeat(86), [UUID], { maxLength: 150 })).toThrow(new RangeError("@softure-ai/jobs: a dedup key prefix must have 1 to 85 characters"));
    expect(() => buildDedupKey("p", [UUID], { maxLength: 10 })).toThrow(new RangeError("@softure-ai/jobs: a dedup key prefix must have 1 to 0 characters"));
  });

  it("refuses an empty part", () => {
    expect(() => buildDedupKey("p", [UUID, ""])).toThrow(new RangeError("@softure-ai/jobs: dedup key part 1 must not be empty"));
  });

  it("refuses a number that is not finite", () => {
    expect(() => buildDedupKey("p", [Number.NaN])).toThrow(new RangeError("@softure-ai/jobs: dedup key part 0 must be a finite number"));
    expect(() => buildDedupKey("p", [Number.POSITIVE_INFINITY])).toThrow(RangeError);
  });
});

describe("hashDedupValue", () => {
  it("answers the sha256 of the value's JSON in hex", () => {
    const value = { assetIds: ids(3), gapSeconds: 0.4, tempos: null };
    expect(hashDedupValue(value)).toBe(sha256(JSON.stringify(value)));
    expect(hashDedupValue(value)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses a value with no JSON", () => {
    expect(() => hashDedupValue(undefined)).toThrow(new TypeError("@softure-ai/jobs: hashDedupValue needs a JSON value"));
  });
});

describe("enqueueJob with a built key", () => {
  let test: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
  });
  afterEach(async () => {
    await test.database.close();
  });

  it("enqueues a key made of forty ids once and answers the live job for the same list", async () => {
    const dedupKey = buildDedupKey("add-clips", [UUID, ids(40).join(",")]);
    const first = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey });
    const second = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: buildDedupKey("add-clips", [UUID, ids(40).join(",")]) });
    expect(second).toEqual({ id: first.id, isDuplicate: true });
  });

  it("still refuses a raw key over 200 characters", async () => {
    await expect(enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: "k".repeat(201) })).rejects.toThrow(
      new RangeError("@softure-ai/jobs: a dedup key must have 1 to 200 characters"),
    );
  });
});
