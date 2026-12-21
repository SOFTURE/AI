// The module factory: options with defaults and their refusals, the manifest in step with module.json, and the
// migration with its health check in PGlite.
import { defineSoftureConfig } from "@softure-ai/core";
import { drafts } from "@softure-ai/drafts";
import { checkDraftsTable } from "@softure-ai/drafts/server";
import { createLlm } from "@softure-ai/llm";
import { fakeModel } from "@softure-ai/llm/testing";
import { describe, expect, it } from "vitest";
import moduleJson from "../module.json" with { type: "json" };
import packageJson from "../package.json" with { type: "json" };
import { createTestDrafts } from "./support.js";

const llm = createLlm({ model: fakeModel({ kind: "text", text: "Hi" }) });
const BASE = {
  llm,
  kinds: { reply: { buildPrompt: () => ({ prompt: "Write a reply." }) } },
  onApproved: () => Promise.resolve({ ok: true as const, value: undefined }),
};

describe("drafts()", () => {
  it("applies the defaults", () => {
    const module = drafts(BASE);
    expect(module.options).toMatchObject({ panelRole: "admin", workingDays: { weekend: [0, 6], holidays: [] } });
    expect(module.options.workingDays.timeZone).toBeUndefined();
  });

  it("refuses a missing model, no kinds, a bad kind name, a kind without a prompt builder and a bad calendar", () => {
    expect(() => drafts({ ...BASE, llm: {} as never })).toThrow(/createLlm/);
    expect(() => drafts({ ...BASE, kinds: {} })).toThrow(/at least one kind/);
    expect(() => drafts({ ...BASE, kinds: { Reply: BASE.kinds.reply } })).toThrow(/lowercase/);
    expect(() => drafts({ ...BASE, kinds: { reply: {} as never } })).toThrow(/buildPrompt|function/);
    expect(() => drafts({ ...BASE, onApproved: undefined as never })).toThrow();
    expect(() => drafts({ ...BASE, workingDays: { timeZone: "Nowhere" } })).toThrow(/time zone/);
    expect(() => drafts({ ...BASE, workingDays: { weekend: [0, 1, 2, 3, 4, 5, 6] } })).toThrow(/working weekday/);
    expect(() => drafts({ ...BASE, workingDays: { holidays: ["2026-13-01"] } })).toThrow(/YYYY-MM-DD/);
  });

  it("refuses a kind's tools that are neither a tool set nor a builder, and maxSteps below 1", () => {
    const reply = BASE.kinds.reply;
    expect(() => drafts({ ...BASE, kinds: { reply: { ...reply, tools: "search" as never } } })).toThrow(/tool set/);
    expect(() => drafts({ ...BASE, kinds: { reply: { ...reply, tools: [] as never } } })).toThrow(/tool set/);
    expect(() => drafts({ ...BASE, kinds: { reply: { ...reply, maxSteps: 0 } } })).toThrow(/maxSteps/);
    expect(() => drafts({ ...BASE, kinds: { reply: { ...reply, maxSteps: 1.5 } } })).toThrow(/maxSteps/);
    expect(drafts({ ...BASE, kinds: { reply: { ...reply, tools: {}, maxSteps: 3 } } }).options.kinds.reply).toMatchObject({ maxSteps: 3 });
  });

  it("keeps module.json in step with the manifest and the package", () => {
    const { manifest } = drafts(BASE);
    expect(moduleJson).toEqual({ ...manifest, dependsOn: manifest.dependsOn });
    expect(moduleJson.version).toBe(packageJson.version);
  });

  it("needs jobs in the config", () => {
    expect(() =>
      defineSoftureConfig({ database: { url: "pglite://" }, locale: "en", timezone: "UTC", appOrigin: "https://app.example.com", modules: [drafts(BASE)] }),
    ).toThrow(/jobs/);
  });

  it("migrates and answers its health check", async () => {
    const test = await createTestDrafts();
    try {
      expect(await checkDraftsTable(test.ctx)).toEqual({ ok: true, value: undefined });
    } finally {
      await test.database.close();
    }
  });
});
