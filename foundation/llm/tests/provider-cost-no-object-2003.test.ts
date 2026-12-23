// Issue #2003: a structured answer the SDK rejects (NoObjectGeneratedError) keeps the cost the provider billed for it.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createLlm, type LlmCallRecord, type UsageRecord } from "../src/index.js";
import { fakeModel, type FakeResponse } from "../src/testing/index.js";

const scoreSchema = z.object({ score: z.number() });
const billed = (cost: number) => ({ openrouter: { usage: { cost } } }) as never;

async function runStructured(response: FakeResponse, pricing?: Parameters<typeof createLlm>[0]["pricing"]) {
  const calls: LlmCallRecord[] = [];
  const usage: UsageRecord[] = [];
  const llm = createLlm({
    model: fakeModel({ modelId: "small" }, response),
    ...(pricing === undefined ? {} : { pricing }),
    onCall: (record) => void calls.push(record),
    onUsage: (record) => void usage.push(record),
  });
  const result = await llm.generateStructured({ schema: scoreSchema, prompt: "Text" });
  return { result, calls, usage };
}

describe("the provider's billed cost of a rejected structured answer", () => {
  it("reaches onCall and onUsage when the answer does not match the schema", async () => {
    const { result, calls, usage } = await runStructured({ kind: "text", text: "no", providerMetadata: billed(0.0004) });

    expect(result).toEqual({ ok: false, error: "llm.invalid_output" });
    expect(calls.map((record) => [record.outcome, record.costUsd, record.costSource])).toEqual([["llm.invalid_output", 0.0004, "provider"]]);
    expect(usage.map((record) => [record.outcome, record.costUsd, record.costSource])).toEqual([["llm.invalid_output", 0.0004, "provider"]]);
  });

  it("reaches onCall and onUsage when the structured answer is cut at the token limit", async () => {
    const { result, calls, usage } = await runStructured({ kind: "truncated", text: '{"sco', providerMetadata: billed(0.0007) });

    expect(result).toEqual({ ok: false, error: "llm.output_truncated" });
    expect(calls.map((record) => [record.outcome, record.costUsd, record.costSource])).toEqual([["llm.output_truncated", 0.0007, "provider"]]);
    expect(usage.map((record) => [record.outcome, record.costUsd, record.costSource])).toEqual([["llm.output_truncated", 0.0007, "provider"]]);
  });

  it("keeps the price table's cost when the provider billed nothing", async () => {
    const { calls } = await runStructured({ kind: "text", text: "no" }, { small: { inputPerMillion: 1_000_000, outputPerMillion: 0 } });

    expect(calls.map((record) => [record.outcome, record.costUsd, record.costSource])).toEqual([["llm.invalid_output", 10, "price_table"]]);
  });
});
