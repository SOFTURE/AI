import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { tool } from "ai";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLlm, type LlmCallRecord, type UsageRecord } from "../src/index.js";
import { fakeModel } from "../src/testing/index.js";

const draftSchema = z.object({ subject: z.string(), facts: z.array(z.string()) });
const DRAFT = { subject: "Your clinic in Krakow", facts: ["opened in 2019"] };
const USAGE_15 = { inputTokens: 10, outputTokens: 5, totalTokens: 15, cachedInputTokens: 0, reasoningTokens: 0 };

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
const tracer = provider.getTracer("test");

function buildSearchTool(results: Record<string, string>) {
  const execute = vi.fn(async ({ query }: { query: string }) => Promise.resolve(results[query] ?? "nothing found"));
  return { execute, search: tool({ description: "Searches the web.", inputSchema: z.object({ query: z.string() }), execute }) };
}

function captureRecords(): { usage: UsageRecord[]; calls: LlmCallRecord[]; onUsage: (r: UsageRecord) => void; onCall: (r: LlmCallRecord) => void } {
  const usage: UsageRecord[] = [];
  const calls: LlmCallRecord[] = [];
  return { usage, calls, onUsage: (record) => void usage.push(record), onCall: (record) => void calls.push(record) };
}

afterEach(() => {
  exporter.reset();
  vi.useRealTimers();
});

afterAll(async () => {
  await provider.shutdown();
});

describe("generateStructured with tools", () => {
  it("answers the schema after tool steps, with the usage and provider cost of every step in one record", async () => {
    const { execute, search } = buildSearchTool({ "clinic krakow": "Opened in 2019." });
    const records = captureRecords();
    const model = fakeModel(
      { modelId: "small", provider: "openrouter" },
      { kind: "tool-call", toolName: "search", input: { query: "clinic krakow" }, providerMetadata: { openrouter: { usage: { cost: 0.001 } } } },
      { kind: "tool-call", toolName: "search", input: { query: "clinic owner" }, providerMetadata: { openrouter: { usage: { cost: 0.002 } } } },
      { kind: "output", value: DRAFT, providerMetadata: { openrouter: { usage: { cost: 0.003 } } } },
    );
    const llm = createLlm({ model, onUsage: records.onUsage, onCall: records.onCall });

    const result = await llm.generateStructured({ schema: draftSchema, prompt: "Research, then write.", tools: { search }, maxSteps: 3 });

    expect(result).toEqual({
      ok: true,
      value: {
        output: DRAFT,
        usage: { inputTokens: 30, outputTokens: 15, totalTokens: 45, cachedInputTokens: 0, reasoningTokens: 0 },
        model: "small",
        costUsd: 0.006,
        costSource: "provider",
      },
    });
    expect(execute.mock.calls.map(([input]) => input)).toEqual([{ query: "clinic krakow" }, { query: "clinic owner" }]);
    expect(model.doGenerateCalls).toHaveLength(3);
    expect(records.usage).toHaveLength(1);
    expect(records.calls).toMatchObject([{ operation: "generateStructured", outcome: "ok", costUsd: 0.006 }]);
  });

  it("feeds the tool result back to the model in the next step", async () => {
    const { search } = buildSearchTool({ "clinic krakow": "Opened in 2019." });
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "clinic krakow" } }, { kind: "output", value: DRAFT });

    await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Research.", tools: { search }, maxSteps: 2 });

    expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain("Opened in 2019.");
  });

  it("asks the last allowed step to answer without calling a tool", async () => {
    const { search } = buildSearchTool({});
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "a" } }, { kind: "output", value: DRAFT });

    await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Research.", tools: { search }, maxSteps: 2 });

    expect(model.doGenerateCalls.map((call) => call.toolChoice)).toEqual([{ type: "auto" }, { type: "none" }]);
    expect(model.doGenerateCalls[1]?.tools?.map((sent) => sent.name)).toEqual(["search"]);
  });

  it("returns llm.invalid_output with the spent usage when the last step still calls a tool", async () => {
    const { search } = buildSearchTool({});
    const records = captureRecords();
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "a" } });

    const result = await createLlm({ model, onUsage: records.onUsage }).generateStructured({
      schema: draftSchema,
      prompt: "Research.",
      tools: { search },
      maxSteps: 2,
    });

    expect(result).toEqual({ ok: false, error: "llm.invalid_output" });
    expect(model.doGenerateCalls).toHaveLength(2);
    // The refused step reports no usage of its own; the finished step's is recorded.
    expect(records.usage).toMatchObject([{ outcome: "llm.invalid_output", usage: USAGE_15 }]);
  });

  it("sends the tools in one step by default and fails a tool call there with llm.invalid_output", async () => {
    const { execute, search } = buildSearchTool({});
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "a" } });

    const result = await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Research.", tools: { search } });

    expect(result).toEqual({ ok: false, error: "llm.invalid_output" });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doGenerateCalls[0]?.toolChoice).toEqual({ type: "auto" });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("answers in one step when the model needs no tool", async () => {
    const { execute, search } = buildSearchTool({});
    const model = fakeModel({ kind: "output", value: DRAFT });

    const result = await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Write.", tools: { search }, maxSteps: 3 });

    expect(result).toMatchObject({ ok: true, value: { output: DRAFT, usage: USAGE_15 } });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(execute).not.toHaveBeenCalled();
  });

  it("gives a throwing tool's error to the model and still answers", async () => {
    const execute = vi.fn(async (): Promise<string> => Promise.reject(new Error("fetch blocked")));
    const fetchPage = tool({ description: "Fetches a page.", inputSchema: z.object({ url: z.string() }), execute });
    const model = fakeModel({ kind: "tool-call", toolName: "fetchPage", input: { url: "https://example.com" } }, { kind: "output", value: DRAFT });

    const result = await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Research.", tools: { fetchPage }, maxSteps: 2 });

    expect(result).toMatchObject({ ok: true, value: { output: DRAFT } });
    expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain("fetch blocked");
  });

  it("applies the time limit to every step and records the usage of the steps that finished", async () => {
    vi.useFakeTimers();
    const { search } = buildSearchTool({});
    const records = captureRecords();
    const model = fakeModel({ modelId: "small" }, { kind: "tool-call", toolName: "search", input: { query: "a" } }, { kind: "hang" });
    const llm = createLlm({ model, timeoutMs: 1_000, onUsage: records.onUsage, onCall: records.onCall });

    const pending = llm.generateStructured({ schema: draftSchema, prompt: "Research.", tools: { search }, maxSteps: 3 });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await pending).toEqual({ ok: false, error: "llm.timeout" });
    expect(records.usage).toMatchObject([{ outcome: "llm.timeout", model: "small", usage: USAGE_15 }]);
    expect(records.calls).toMatchObject([{ outcome: "llm.timeout", usage: USAGE_15 }]);
  });

  it("records the usage of the finished steps when the provider fails in a later step", async () => {
    const { search } = buildSearchTool({});
    const records = captureRecords();
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "a" } }, { kind: "unavailable" });

    const result = await createLlm({ model, maxRetries: 0, onCall: records.onCall }).generateStructured({
      schema: draftSchema,
      prompt: "Research.",
      tools: { search },
      maxSteps: 3,
    });

    expect(result).toEqual({ ok: false, error: "llm.unavailable" });
    expect(records.calls).toMatchObject([{ outcome: "llm.unavailable", usage: USAGE_15 }]);
  });

  it("refuses a maxSteps that is not a whole number of 1 or more before calling the model", async () => {
    const model = fakeModel({ kind: "output", value: DRAFT });
    const llm = createLlm({ model });

    await expect(llm.generateStructured({ schema: draftSchema, prompt: "x", maxSteps: 0 })).rejects.toThrow(
      "createLlm: generateStructured: maxSteps must be a whole number of 1 or more",
    );
    await expect(llm.generateText({ prompt: "x", maxSteps: 1.5 })).rejects.toThrow("createLlm: generateText: maxSteps must be a whole number of 1 or more");
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("sends no tools without tools, whatever maxSteps says", async () => {
    const model = fakeModel({ kind: "output", value: DRAFT });

    await createLlm({ model }).generateStructured({ schema: draftSchema, prompt: "Write.", maxSteps: 3 });

    expect(model.doGenerateCalls[0]?.tools).toBeUndefined();
  });
});

describe("generateText with tools", () => {
  it("answers text from the final step after a tool step", async () => {
    const { search } = buildSearchTool({ weather: "Sunny." });
    const model = fakeModel({ kind: "tool-call", toolName: "search", input: { query: "weather" }, text: "Let me check." }, { kind: "text", text: " It is sunny. " });

    const result = await createLlm({ model }).generateText({ prompt: "Weather?", tools: { search }, maxSteps: 2 });

    expect(result).toMatchObject({ ok: true, value: { text: "It is sunny.", truncated: false, usage: { totalTokens: 30 } } });
  });
});

describe("spans of a call with tools", () => {
  it("count the steps and add one event per tool call, without its input or output", async () => {
    const execute = vi.fn(async ({ query }: { query: string }) => (query === "fail" ? Promise.reject(new Error("down")) : Promise.resolve("private result")));
    const search = tool({ description: "Searches.", inputSchema: z.object({ query: z.string() }), execute });
    const model = fakeModel(
      { kind: "tool-call", toolName: "search", input: { query: "private query" } },
      { kind: "tool-call", toolName: "search", input: { query: "fail" } },
      { kind: "output", value: DRAFT },
    );

    await createLlm({ model, tracer }).generateStructured({ schema: draftSchema, prompt: "Research.", tools: { search }, maxSteps: 3 });

    const [span] = exporter.getFinishedSpans();
    expect(span?.attributes["softure.llm.steps"]).toBe(3);
    expect(span?.events.map((event) => ({ name: event.name, attributes: event.attributes }))).toEqual([
      {
        name: "gen_ai.tool.call",
        attributes: {
          "gen_ai.tool.name": "search",
          "gen_ai.tool.call.id": "call-1",
          "softure.llm.step": 1,
          "softure.llm.tool.provider_executed": false,
          "softure.llm.tool.outcome": "ok",
        },
      },
      {
        name: "gen_ai.tool.call",
        attributes: {
          "gen_ai.tool.name": "search",
          "gen_ai.tool.call.id": "call-2",
          "softure.llm.step": 2,
          "softure.llm.tool.provider_executed": false,
          "softure.llm.tool.outcome": "error",
        },
      },
    ]);
    expect(JSON.stringify(span?.events)).not.toMatch(/private query|private result/);
  });

  it("stay as before for a call without tools", async () => {
    await createLlm({ model: fakeModel({ kind: "output", value: DRAFT }), tracer }).generateStructured({ schema: draftSchema, prompt: "x" });

    const [span] = exporter.getFinishedSpans();
    expect(span?.attributes["softure.llm.steps"]).toBeUndefined();
    expect(span?.events).toEqual([]);
  });
});
