// Matching observations into entities: hard keys, platform keys, the thresholds, the judge and its limit, updates,
// dedupe and resplit.
import type { EntityJudge, JudgeRequest } from "@softure-ai/entity-resolution";
import { getEntity, ingestObservations, listReviewQueue, markPlatformKey, resplitEntity, runDedupe } from "@softure-ai/entity-resolution/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createConfig, createTestResolution, extractKeys, FAR, HERE, listGroups, listing, listLog, NEAR, type TestResolution } from "./support.js";

let test: TestResolution;

beforeEach(async () => {
  test = await createTestResolution();
});

afterEach(async () => {
  await test.database.close();
});

function fixedJudge(verdict: "yes" | "no" | "unsure", calls: JudgeRequest[] = []): EntityJudge {
  return (request) => {
    calls.push(request);
    return Promise.resolve({ verdict, reason: `judge says ${verdict}` });
  };
}

async function ingest(...inputs: Parameters<typeof listing>[]) {
  const result = await ingestObservations(test.ctx, inputs.map((args) => listing(...args)), { extractKeys });
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("hard keys", () => {
  it("attach an observation sharing a normalised phone or domain, however it was written", async () => {
    const { results } = await ingest(
      ["maps", "m1", { name: "Salon Ania", phone: "601 234 567", address: "ul. Piotrkowska 12, Lodz", ...HERE }],
      ["website", "w1", { name: "Studio Fryzur", phone: "+48 601-234-567", domain: "https://www.salon-ania.pl/" }],
      ["instagram", "i1", { name: "salon.ania", domain: "salon-ania.pl" }],
    );
    expect(results.map((result) => result.outcome.kind)).toEqual(["created", "attached", "attached"]);
    expect(results[1]?.outcome).toMatchObject({ method: "hard_key", score: null });
    expect(await listGroups(test.database)).toEqual([["instagram/i1", "maps/m1", "website/w1"]]);
    expect(await listLog(test.database)).toEqual(["attach hard_key", "attach hard_key"]);
  });

  it("merge two entities an observation links by two different keys, the older one surviving", async () => {
    const first = await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }]);
    await ingest(["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", ...FAR }]);
    const { results, report } = await ingest(["facebook", "f1", { name: "Ania", phone: "601234567", domain: "ania-hair.pl" }]);
    expect(results[0]?.outcome).toMatchObject({ kind: "attached", entityId: first.results[0]?.outcome.entityId });
    expect(report.merged).toBe(1);
    expect(await listGroups(test.database)).toEqual([["facebook/f1", "maps/m1", "website/w1"]]);
  });

  it("never attach through a platform key, configured or marked at runtime", async () => {
    await ingest(["booking", "b1", { name: "Salon Ania", domain: "https://booksy.com/pl-pl/123", ...HERE }]);
    await ingest(["booking", "b2", { name: "Pizzeria Roma", domain: "booksy.com", ...FAR }]);
    expect(await listGroups(test.database)).toEqual([["booking/b1"], ["booking/b2"]]);

    expect(await markPlatformKey(test.ctx, { type: "phone", value: "+48 22 100 20 30", note: "franchise hotline" })).toMatchObject({ ok: true, value: { value: "+48221002030" } });
    await ingest(["maps", "m1", { name: "Barber One Centrum", phone: "22 100 20 30", ...HERE }], ["maps", "m2", { name: "Kwiaciarnia Lilia", phone: "(22) 100-20-30", ...FAR }]);
    expect(await listGroups(test.database)).toEqual([["booking/b1"], ["booking/b2"], ["maps/m1"], ["maps/m2"]]);
  });
});

describe("the rule score", () => {
  it("attaches at or above the merge threshold, with its score in the ledger", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }]);
    const { results } = await ingest(["booking", "b1", { name: "SALON ANIA sp. z o.o.", address: "Piotrkowska 12 Lodz", ...HERE }]);
    expect(results[0]?.outcome).toMatchObject({ kind: "attached", method: "rule", score: 1 });
    expect(await listLog(test.database)).toEqual(["attach rule"]);
  });

  it("creates a new entity below the review threshold", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }]);
    const { results, report } = await ingest(["maps", "m2", { name: "Salon Roma", address: "ul. Zgierska 140, Lodz", ...FAR }]);
    expect(results[0]?.outcome.kind).toBe("created");
    expect(report).toEqual({ merged: 0, queuedForReview: 0, rejected: 0, judgeCalls: 0 });
    expect(await listGroups(test.database)).toEqual([["maps/m1"], ["maps/m2"]]);
  });

  it("queues the review band without a judge, once per pair", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }]);
    const { report } = await ingest(["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }]);
    expect(report.queuedForReview).toBe(1);
    const queue = await listReviewQueue(test.ctx);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ reason: "no_judge" });
    expect(queue[0]?.score).toBeGreaterThanOrEqual(0.6);
    expect(queue[0]?.score).toBeLessThan(0.85);
    expect(await runDedupe(test.ctx)).toEqual({ merged: 0, queuedForReview: 0, rejected: 0, judgeCalls: 0 });
  });

  it("follows the configured thresholds", async () => {
    await test.database.close();
    test = await createTestResolution(createConfig({ thresholds: { merge: 0.5, review: 0.4 } }));
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }]);
    const { results } = await ingest(["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }]);
    expect(results[0]?.outcome).toMatchObject({ kind: "attached", method: "rule" });
  });
});

describe("the judge", () => {
  const ANIA = ["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }] as const;
  const ANNY = ["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }] as const;

  it("merges on yes, with the judge's reason in the ledger", async () => {
    const calls: JudgeRequest[] = [];
    await ingest([...ANIA]);
    const result = await ingestObservations(test.ctx, [listing(...ANNY)], { extractKeys, judge: fixedJudge("yes", calls) });
    expect(result).toMatchObject({ ok: true, value: { report: { merged: 1, judgeCalls: 1 } } });
    expect(calls[0]?.left.names).toEqual(["Salon Anny"]);
    expect(calls[0]?.right.names).toEqual(["Salon Ania"]);
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"]]);
    expect(await listLog(test.database)).toEqual(["merge ai"]);
  });

  it("remembers a no and never asks about the pair again", async () => {
    const calls: JudgeRequest[] = [];
    await ingest([...ANIA]);
    await ingestObservations(test.ctx, [listing(...ANNY)], { extractKeys, judge: fixedJudge("no", calls) });
    expect(await runDedupe(test.ctx, { judge: fixedJudge("yes", calls) })).toMatchObject({ merged: 0, judgeCalls: 0 });
    expect(calls).toHaveLength(1);
    expect(await listGroups(test.database)).toEqual([["maps/m1"], ["website/w1"]]);
  });

  it("queues unsure and everything past the run's limit", async () => {
    await test.database.close();
    test = await createTestResolution(createConfig({ judge: { maxCallsPerRun: 1 } }));
    await ingest([...ANIA], ["maps", "m2", { name: "Salon Ewa", address: "ul. Zgierska 140, Lodz", ...FAR }]);
    const calls: JudgeRequest[] = [];
    const result = await ingestObservations(
      test.ctx,
      [listing(...ANNY), listing("website", "w2", { name: "Salon Ewy", address: "ul. Zgierska 142, Lodz", lat: FAR.lat + 0.0009, lng: FAR.lng })],
      { extractKeys, judge: fixedJudge("unsure", calls) },
    );
    expect(result).toMatchObject({ ok: true, value: { report: { queuedForReview: 2, judgeCalls: 1 } } });
    expect(calls).toHaveLength(1);
    expect((await listReviewQueue(test.ctx)).map((item) => item.reason).sort()).toEqual(["judge says unsure", "judge_limit"]);
  });

  it("queues the pair when the judge fails", async () => {
    await ingest([...ANIA]);
    const failing: EntityJudge = () => Promise.reject(new Error("boom"));
    await ingestObservations(test.ctx, [listing(...ANNY)], { extractKeys, judge: failing });
    expect((await listReviewQueue(test.ctx)).map((item) => item.reason)).toEqual(["judge_failed"]);
  });
});

describe("updates, dedupe and resplit", () => {
  it("updates an observation seen again and re-matches its entity", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }], ["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", ...FAR }]);
    const { results } = await ingest(["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", phone: "601 234 567", ...FAR }]);
    expect(results[0]?.outcome.kind).toBe("updated");
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"]]);
  });

  it("dedupes existing entities once a later key links them", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }], ["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", ...FAR }]);
    // A key added behind the module's back (e.g. an import) links them; the pass finds it.
    await test.database.client.query(`
      insert into entity_resolution.observation_keys (observation_id, type, value)
      select id, 'phone', '+48601234567' from entity_resolution.observations where external_id = 'w1'
    `);
    expect(await runDedupe(test.ctx)).toMatchObject({ merged: 1 });
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"]]);
  });

  it("resplits an entity merged through a key marked as a platform afterwards", async () => {
    await ingest(["maps", "m1", { name: "Barber One", phone: "221002030", ...HERE }], ["maps", "m2", { name: "Kwiaciarnia Lilia", phone: "22 100 20 30", ...FAR }], [
      "website",
      "w1",
      { name: "Barber One", domain: "barber-one.pl", phone: "221002030", ...HERE },
    ]);
    const [group] = await listGroups(test.database);
    expect(group).toHaveLength(3);
    await markPlatformKey(test.ctx, { type: "phone", value: "221002030" });
    const entityId = (await test.database.client.query<{ entity_id: string }>(`select entity_id from entity_resolution.observations where external_id = 'm1'`)).rows[0]!.entity_id;
    const report = await resplitEntity(test.ctx, entityId);
    expect(report.ok).toBe(true);
    // Barber One's two listings share name and place, the flower shop is apart.
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"], ["maps/m2"]]);
    expect((await getEntity(test.ctx, entityId))?.observations.map((observation) => observation.externalId)).toEqual(["m1", "w1"]);
    expect(await resplitEntity(test.ctx, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, error: "entity-resolution.not_found" });
  });

  it("refuses an observation without a source or id, storing nothing", async () => {
    expect(await ingestObservations(test.ctx, [listing("maps", "m1", { name: "A" }), listing("", "x", {})], { extractKeys })).toEqual({
      ok: false,
      error: "entity-resolution.invalid_observation",
    });
    expect(await listGroups(test.database)).toEqual([]);
  });

  it("reports keys that did not normalise", async () => {
    const { results } = await ingest(["maps", "m1", { name: "Salon Ania", phone: "call us", domain: "salon-ania.pl" }]);
    expect(results[0]?.droppedKeys).toEqual([{ type: "phone", value: "call us" }]);
  });
});
