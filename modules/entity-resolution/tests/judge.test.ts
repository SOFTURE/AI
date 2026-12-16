// The LLM judge: the cards in the prompt, the structured verdict, and failures turned into unsure.
import { createLlm } from "@softure-ai/llm";
import { fakeModel } from "@softure-ai/llm/testing";
import type { JudgeRequest } from "@softure-ai/entity-resolution";
import { createLlmJudge, describeCard, ingestObservations, listReviewQueue } from "@softure-ai/entity-resolution/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestResolution, extractKeys, HERE, listGroups, listing, NEAR, type TestResolution } from "./support.js";

const REQUEST: JudgeRequest = {
  left: { entityId: "a", names: ["Salon Ania"], addresses: ["piotrkowska 12 lodz"], keys: [{ type: "phone", value: "+48601234567" }], sources: ["maps"], points: [HERE] },
  right: { entityId: "b", names: ["Salon Anny"], addresses: ["piotrkowska 14 lodz"], keys: [], sources: ["website"], points: [] },
  score: 0.78,
};

describe("createLlmJudge", () => {
  it("sends both cards and returns the model's verdict", async () => {
    const model = fakeModel({ kind: "output", value: { verdict: "yes", reason: "Same street, same owner name." } });
    const judge = createLlmJudge(createLlm({ model }));
    expect(await judge(REQUEST)).toEqual({ verdict: "yes", reason: "Same street, same owner name." });
    const prompt = JSON.stringify(model.doGenerateCalls[0]?.prompt);
    expect(prompt).toContain("Salon Ania");
    expect(prompt).toContain("phone: +48601234567");
    expect(prompt).toContain("Rule score: 0.78 of 1.");
  });

  it("answers unsure with the error code when the model fails or answers off-schema", async () => {
    expect(await createLlmJudge(createLlm({ model: fakeModel({ kind: "unavailable" }), maxRetries: 0 }))(REQUEST)).toEqual({
      verdict: "unsure",
      reason: "judge_failed: llm.unavailable",
    });
    expect(await createLlmJudge(createLlm({ model: fakeModel({ kind: "output", value: { verdict: "maybe" } }) }))(REQUEST)).toEqual({
      verdict: "unsure",
      reason: "judge_failed: llm.invalid_output",
    });
  });

  it("renders a card line by line", () => {
    expect(describeCard("Record A", REQUEST.left)).toBe(
      ["Record A:", "- names: Salon Ania", "- addresses: piotrkowska 12 lodz", "- phone: +48601234567", "- coordinates: 51.76000,19.45700", "- sources: maps"].join("\n"),
    );
  });
});

describe("the judge in a run", () => {
  let test: TestResolution;

  beforeEach(async () => {
    test = await createTestResolution();
  });

  afterEach(async () => {
    await test.database.close();
  });

  it("merges on the fake model's yes and queues its unsure", async () => {
    const model = fakeModel({ kind: "output", value: { verdict: "yes", reason: "Same salon." } }, { kind: "output", value: { verdict: "unsure", reason: "Could be a branch." } });
    const judge = createLlmJudge(createLlm({ model }));
    const ania = listing("maps", "m1", { name: "Salon Ania", address: "ul. Piotrkowska 12, Lodz", ...HERE });
    const anny = listing("website", "w1", { name: "Salon Anny", address: "ul. Piotrkowska 14, Lodz", ...NEAR });
    await ingestObservations(test.ctx, [ania, anny], { extractKeys, judge });
    expect(await listGroups(test.database)).toEqual([["maps/m1", "website/w1"]]);

    const anka = listing("booking", "b1", { name: "Salon Anki", address: "ul. Piotrkowska 16, Lodz", lat: NEAR.lat + 0.0009, lng: NEAR.lng });
    const result = await ingestObservations(test.ctx, [anka], { extractKeys, judge });
    expect(result).toMatchObject({ ok: true, value: { report: { judgeCalls: 1 } } });
    expect((await listReviewQueue(test.ctx)).map((item) => item.reason)).toEqual(["Could be a branch."]);
    expect(model.doGenerateCalls).toHaveLength(2);
  });
});
