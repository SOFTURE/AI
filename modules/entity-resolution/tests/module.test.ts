// The module definition: its manifest, its options and the constraints of its tables.
import { readFileSync } from "node:fs";
import { toModuleJson } from "@softure-ai/core";
import { entityResolution, entityResolutionMessages, getEntityResolutionErrorMessage } from "@softure-ai/entity-resolution";
import { checkEntityResolutionTables } from "@softure-ai/entity-resolution/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestResolution, NOW, type TestResolution } from "./support.js";

describe("the entity resolution module", () => {
  it("ships a module.json equal to its manifest", () => {
    const moduleJson: unknown = JSON.parse(readFileSync(new URL("../module.json", import.meta.url), "utf8"));
    expect(moduleJson).toEqual(toModuleJson(entityResolution));
  });

  it("keeps the package version and the manifest version in step", () => {
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(entityResolution.manifest.version).toBe(manifest.version);
  });

  it("fills in the defaults", () => {
    expect(entityResolution().options).toEqual({
      defaultCountry: "PL",
      hardKeyTypes: ["domain", "phone", "email", "social", "tax_id"],
      platformKeys: [],
      thresholds: { merge: 0.85, review: 0.6 },
      weights: { name: 0.5, address: 0.2, geo: 0.2, softKeys: 0.1 },
      geo: { closeMeters: 50, farMeters: 1000 },
      maxCandidates: 50,
      judge: { maxCallsPerRun: 20 },
      suspicious: { maxDistinctHardKeys: 3 },
      adminRole: "admin",
    });
  });

  it("normalises the configured platform keys", () => {
    expect(entityResolution({ platformKeys: [{ type: "domain", value: "https://www.Booksy.com/pl-pl" }, { type: "phone", value: "22 100 20 30" }] }).options.platformKeys).toEqual([
      { type: "domain", value: "booksy.com" },
      { type: "phone", value: "+48221002030" },
    ]);
  });

  it("refuses options it cannot run with, listing every problem", () => {
    expect(() =>
      entityResolution({
        defaultCountry: "ZZ",
        thresholds: { merge: 0.5, review: 0.7 },
        geo: { closeMeters: 500, farMeters: 100 },
        platformKeys: [{ type: "phone", value: "call us" }],
      }),
    ).toThrow(/options\.defaultCountry: must be one of/);
    expect(() => entityResolution({ thresholds: { merge: 0.5, review: 0.7 }, geo: { closeMeters: 500, farMeters: 100 }, platformKeys: [{ type: "phone", value: "call us" }] })).toThrow(
      [
        'Invalid SOFTURE configuration in module "entity-resolution":',
        "- options.thresholds.review: must not be above thresholds.merge",
        "- options.geo.closeMeters: must be below geo.farMeters",
        "- options.platformKeys.0.value: is not a valid phone",
      ].join("\n"),
    );
  });

  it("ships English copy for every error code", () => {
    expect(Object.keys(entityResolutionMessages)).toEqual(["en"]);
    expect(getEntityResolutionErrorMessage("entity-resolution.already_undone")).toBe("This change was already undone.");
    expect(getEntityResolutionErrorMessage("entity-resolution.review_closed")).toBe("Someone already decided this pair.");
  });
});

describe("the tables", () => {
  let test: TestResolution;

  beforeEach(async () => {
    test = await createTestResolution();
  });

  afterEach(async () => {
    await test.database.close();
  });

  it("answer the health probe", async () => {
    expect(await checkEntityResolutionTables({ db: test.database.db, clock: test.ctx.clock, config: test.ctx.config })).toEqual({ ok: true, value: undefined });
  });

  it("refuse a merged entity without a target and a pair stored in the wrong order", async () => {
    const at = NOW.toISOString();
    await expect(test.database.client.query(`insert into entity_resolution.entities (status, created_at, updated_at) values ('merged', '${at}', '${at}')`)).rejects.toThrow();
    const ids = await test.database.client.query<{ id: string }>(
      `insert into entity_resolution.entities (status, created_at, updated_at) values ('active', '${at}', '${at}'), ('active', '${at}', '${at}') returning id`,
    );
    const [a, b] = ids.rows.map((row) => row.id).sort();
    await expect(
      test.database.client.query(`insert into entity_resolution.rejected_pairs (entity_a, entity_b, method, created_at) values ('${b!}', '${a!}', 'human', '${at}')`),
    ).rejects.toThrow();
  });
});
