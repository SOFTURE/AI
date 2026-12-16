// Decisions on the ledger: undo, review accept and reject, re-check, and the reads of the admin page.
import {
  acceptReview,
  findSuspiciousEntities,
  getEntity,
  ingestObservations,
  listMatchLog,
  listRecentMerges,
  listReviewQueue,
  recheckPair,
  rejectReview,
  runDedupe,
  undoMerge,
} from "@softure-ai/entity-resolution/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestResolution, extractKeys, FAR, HERE, listGroups, listing, NEAR, type TestResolution } from "./support.js";

let test: TestResolution;

beforeEach(async () => {
  test = await createTestResolution();
});

afterEach(async () => {
  await test.database.close();
});

async function ingest(...inputs: Parameters<typeof listing>[]) {
  const result = await ingestObservations(test.ctx, inputs.map((args) => listing(...args)), { extractKeys });
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

async function findMergeLogId(): Promise<string> {
  const merges = await listRecentMerges(test.ctx);
  const merge = merges.find((entry) => entry.action === "merge");
  if (merge === undefined) throw new Error("no merge in the ledger");
  return merge.id;
}

describe("undoMerge", () => {
  it("restores both entities after later attaches, which stay with the survivor", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }], ["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", ...FAR }]);
    // Links both: the website's entity merges into the maps one.
    await ingest(["facebook", "f1", { name: "Ania", phone: "601234567", domain: "ania-hair.pl" }]);
    // Attached afterwards through the maps phone.
    await ingest(["instagram", "i1", { name: "salon.ania", phone: "+48 601 234 567" }]);
    expect(await listGroups(test.database)).toEqual([["facebook/f1", "instagram/i1", "maps/m1", "website/w1"]]);

    const logId = await findMergeLogId();
    const undone = await undoMerge(test.ctx, logId, { actor: "admin-1" });
    expect(undone.ok).toBe(true);
    expect(await listGroups(test.database)).toEqual([["facebook/f1", "instagram/i1", "maps/m1"], ["website/w1"]]);
    if (!undone.ok) return;
    expect((await getEntity(test.ctx, undone.value.restoredEntityId))?.status).toBe("active");
    expect(undone.value.movedObservationIds).toHaveLength(1);

    // The pair is remembered: a dedupe does not merge it back, and a second undo is refused.
    expect(await runDedupe(test.ctx)).toMatchObject({ merged: 0 });
    expect(await undoMerge(test.ctx, logId)).toEqual({ ok: false, error: "entity-resolution.already_undone" });
    const history = await listMatchLog(test.ctx, undone.value.restoredEntityId);
    expect(history.map((entry) => entry.action).sort()).toEqual(["merge", "reject", "undo"]);
    expect(history.find((entry) => entry.action === "merge")?.undoneAt).not.toBeNull();
  });

  it("restores an absorbed entity whose survivor was merged again since", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }], ["website", "w1", { name: "Ania Hair", domain: "ania-hair.pl", ...FAR }]);
    await ingest(["facebook", "f1", { name: "Ania", phone: "601234567", domain: "ania-hair.pl" }]);
    const firstMerge = await findMergeLogId();
    // A newer entity, then a link that merges it in too.
    await ingest(["booking", "b1", { name: "Ania Studio", email: "kontakt@ania.pl", ...FAR }]);
    await ingest(["instagram", "i1", { name: "salon.ania", email: "kontakt@ania.pl", phone: "601234567" }]);
    expect(await listGroups(test.database)).toHaveLength(1);

    expect((await undoMerge(test.ctx, firstMerge)).ok).toBe(true);
    expect(await listGroups(test.database)).toEqual([["booking/b1", "facebook/f1", "instagram/i1", "maps/m1"], ["website/w1"]]);
  });

  it("moves an attached observation into a new entity", async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", phone: "601234567", ...HERE }]);
    const { results } = await ingest(["website", "w1", { name: "Kwiaciarnia", phone: "601234567" }]);
    const outcome = results[0]?.outcome;
    if (outcome?.kind !== "attached") throw new Error("expected an attach");
    expect((await undoMerge(test.ctx, outcome.logId)).ok).toBe(true);
    expect(await listGroups(test.database)).toEqual([["maps/m1"], ["website/w1"]]);
  });

  it("refuses unknown rows and rows that are not an attach or a merge", async () => {
    expect(await undoMerge(test.ctx, "00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, error: "entity-resolution.not_found" });
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }], ["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }]);
    const review = (await test.database.client.query<{ id: string }>(`select id from entity_resolution.match_log where action = 'review'`)).rows[0]!;
    expect(await undoMerge(test.ctx, review.id)).toEqual({ ok: false, error: "entity-resolution.not_undoable" });
  });
});

describe("the review queue", () => {
  beforeEach(async () => {
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }], ["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }]);
  });

  it("lists open pairs with both cards", async () => {
    const [item] = await listReviewQueue(test.ctx);
    expect(item?.left.names.concat(item.right.names).sort()).toEqual(["Salon Ania", "Salon Anny"]);
    expect(item?.left.sources.concat(item.right.sources).sort()).toEqual(["maps", "website"]);
  });

  it("merges an accepted pair, the older entity surviving, and closes the item", async () => {
    const [item] = await listReviewQueue(test.ctx);
    const accepted = await acceptReview(test.ctx, item!.id, { actor: "admin-1" });
    expect(accepted).toMatchObject({ ok: true });
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"]]);
    expect(await listReviewQueue(test.ctx)).toEqual([]);
    expect(await acceptReview(test.ctx, item!.id)).toEqual({ ok: false, error: "entity-resolution.review_closed" });
    const [merge] = await listRecentMerges(test.ctx);
    expect(merge).toMatchObject({ action: "merge", method: "human", actor: "admin-1", entityName: "Salon Ania" });
  });

  it("remembers a rejected pair until it is re-checked", async () => {
    const [item] = await listReviewQueue(test.ctx);
    expect(await rejectReview(test.ctx, item!.id, { actor: "admin-1" })).toMatchObject({ ok: true });
    expect(await runDedupe(test.ctx)).toMatchObject({ queuedForReview: 0 });
    expect(await listReviewQueue(test.ctx)).toEqual([]);

    expect(await recheckPair(test.ctx, item!.left.entityId, item!.right.entityId)).toEqual({ ok: true, value: { removed: true } });
    expect(await runDedupe(test.ctx)).toMatchObject({ queuedForReview: 1 });
    expect(await recheckPair(test.ctx, item!.left.entityId, item!.right.entityId)).toEqual({ ok: true, value: { removed: false } });
  });

});

describe("an open review item", () => {
  it("moves to the survivor when one side is merged into an older entity", async () => {
    await ingest(["crm", "c1", { name: "Hair by Anny", email: "anny@example.com", ...FAR }]);
    await ingest(["maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE }], ["website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR }]);
    expect(await listReviewQueue(test.ctx)).toHaveLength(1);
    // The website turns out to share the older CRM record's email: it merges into it.
    await test.database.client.query(`
      insert into entity_resolution.observation_keys (observation_id, type, value)
      select id, 'email', 'anny@example.com' from entity_resolution.observations where external_id = 'w1'
    `);
    expect(await runDedupe(test.ctx)).toMatchObject({ merged: 1 });
    const [item] = await listReviewQueue(test.ctx);
    expect(item?.left.sources.concat(item.right.sources).sort()).toEqual(["crm", "maps", "website"]);
  });
});

describe("findSuspiciousEntities", () => {
  it("lists entities with more distinct values of one hard key type than allowed, platform keys left out", async () => {
    await ingest(
      ["maps", "m1", { name: "Galeria", phone: "601000001", domain: "galeria.pl" }],
      ["maps", "m2", { name: "Galeria A", phone: "601000002", domain: "galeria.pl" }],
      ["maps", "m3", { name: "Galeria B", phone: "601000003", domain: "galeria.pl" }],
      ["maps", "m4", { name: "Galeria C", phone: "601000004", domain: "galeria.pl" }],
      ["booking", "b1", { name: "Other", domain: "booksy.com" }],
    );
    const suspicious = await findSuspiciousEntities(test.ctx);
    expect(suspicious).toEqual([{ entityId: expect.any(String) as string, name: "Galeria", keyType: "phone", distinctValues: 4, observations: 4 }]);
  });
});
