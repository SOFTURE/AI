import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { APICallError, RetryError } from "ai";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createEmbedder, createLlm, type LlmCallRecord } from "../src/index.js";
import { readProviderError } from "../src/provider-error.js";
import { fakeChatModel, fakeEmbeddingModel, fakeModel } from "../src/testing/index.js";

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
const tracer = provider.getTracer("test");

const CREDIT_MESSAGE = "Your credit balance is too low to access the Anthropic API.";
const OPENROUTER_BODY = JSON.stringify({
  error: {
    message: "Provider returned error",
    code: 400,
    metadata: {
      raw: JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: CREDIT_MESSAGE } }),
      provider_name: "Anthropic",
    },
  },
});
const REFUSAL = {
  statusCode: 400,
  retryable: false,
  message: `Provider returned error (Anthropic): invalid_request_error: ${CREDIT_MESSAGE}`,
};

afterEach(() => {
  exporter.reset();
});

afterAll(async () => {
  await provider.shutdown();
});

function recordCalls(): { calls: LlmCallRecord[]; onCall: (record: LlmCallRecord) => void } {
  const calls: LlmCallRecord[] = [];
  return { calls, onCall: (record) => void calls.push(record) };
}

describe("llm.unavailable carries the provider's error (#2002)", () => {
  it("gives a 400 refusal's status, retryability and upstream message on the result, the record and the span", async () => {
    const { calls, onCall } = recordCalls();
    const llm = createLlm({
      model: fakeModel({ kind: "unavailable", statusCode: 400, responseBody: OPENROUTER_BODY }),
      onCall,
      tracer,
    });

    const result = await llm.generateText({ prompt: "private prompt" });

    expect(result).toEqual({ ok: false, error: "llm.unavailable" });
    expect(!result.ok && result.providerError).toEqual(REFUSAL);
    expect(calls).toEqual([expect.objectContaining({ outcome: "llm.unavailable", providerError: REFUSAL })]);
    const [span] = exporter.getFinishedSpans();
    expect(span?.attributes).toMatchObject({
      "softure.llm.outcome": "llm.unavailable",
      "softure.llm.provider.status_code": 400,
      "softure.llm.provider.retryable": false,
      "softure.llm.provider.message": REFUSAL.message,
    });
    expect(JSON.stringify([result, calls, span?.attributes])).not.toContain("private prompt");
  });

  it("keeps the reason out of a result passed on as it is", async () => {
    const llm = createLlm({ model: fakeModel({ kind: "unavailable", statusCode: 400, responseBody: OPENROUTER_BODY }) });

    const result = await llm.generateText({ prompt: "Hi" });

    expect(JSON.stringify(result)).toBe('{"ok":false,"error":"llm.unavailable"}');
    expect({ ...result }).toEqual({ ok: false, error: "llm.unavailable" });
  });

  it("gives the same reason from generateStructured", async () => {
    const llm = createLlm({ model: fakeModel({ kind: "unavailable", statusCode: 400, responseBody: OPENROUTER_BODY }) });

    const result = await llm.generateStructured({ schema: z.object({ a: z.string() }), prompt: "Hi" });

    expect(!result.ok && result.providerError).toEqual(REFUSAL);
  });

  it("keeps a 503 retryable", async () => {
    const llm = createLlm({ model: fakeModel({ kind: "unavailable", statusCode: 503, retryable: true }), maxRetries: 0 });

    const result = await llm.generateText({ prompt: "Hi" });

    expect(!result.ok && result.providerError).toEqual({ statusCode: 503, retryable: true, message: "fakeModel: the provider is unavailable" });
  });

  it("has no provider error on a timeout", async () => {
    const { calls, onCall } = recordCalls();
    const llm = createLlm({ model: fakeModel({ kind: "hang" }), onCall });

    const result = await llm.generateText({ prompt: "Hi", timeoutMs: 10 });

    expect(result).toEqual({ ok: false, error: "llm.timeout" });
    expect(!result.ok && result.providerError).toBeUndefined();
    expect(calls[0]).not.toHaveProperty("providerError");
  });

  it("records the provider error of embedTexts", async () => {
    const { calls, onCall } = recordCalls();
    const embedder = createEmbedder({ model: fakeEmbeddingModel({ dimensions: 4, behaviour: "unavailable" }), dimensions: 4, onCall });

    const result = await embedder.embedTexts({ values: ["a"] });

    const providerError = { statusCode: 503, retryable: false, message: "fakeEmbeddingModel: unavailable" };
    expect(!result.ok && result.providerError).toEqual(providerError);
    expect(calls).toEqual([expect.objectContaining({ outcome: "llm.unavailable", providerError })]);
  });

  it("records the provider error of a streamed chat", async () => {
    const { calls, onCall } = recordCalls();
    const llm = createLlm({
      model: fakeChatModel({ kind: "unavailable", statusCode: 400, responseBody: OPENROUTER_BODY }),
      onCall,
      maxRetries: 0,
    });

    const stream = llm.streamChat({ prompt: "Hi" });
    await stream.consumeStream();
    await stream.recorded;

    expect(calls).toEqual([expect.objectContaining({ outcome: "llm.unavailable", providerError: REFUSAL })]);
  });
});

describe("readProviderError", () => {
  const apiError = (fields: { statusCode?: number; isRetryable?: boolean; responseBody?: string; message?: string }) =>
    new APICallError({
      message: fields.message ?? "Bad Request",
      url: "https://provider.invalid/v1",
      requestBodyValues: { prompt: "private prompt" },
      ...fields,
    });

  it("reads the last error of exhausted retries", () => {
    const last = apiError({ statusCode: 503, isRetryable: true, message: "Service Unavailable" });
    const error = new RetryError({ message: "Failed after 3 attempts", reason: "maxRetriesExceeded", errors: [last, last, last] });

    expect(readProviderError(error)).toEqual({ statusCode: 503, retryable: true, message: "Service Unavailable" });
  });

  it("uses the error's message when the body is not JSON, and never the request body", () => {
    const error = apiError({ statusCode: 401, responseBody: "<html>Unauthorized</html>", message: "Unauthorized" });

    expect(readProviderError(error)).toEqual({ statusCode: 401, retryable: false, message: "Unauthorized" });
  });

  it("reads a plain OpenAI-style error body", () => {
    const body = JSON.stringify({ error: { message: "Incorrect API key provided.", type: "invalid_request_error" } });

    expect(readProviderError(apiError({ statusCode: 401, responseBody: body }))?.message).toBe("Incorrect API key provided.");
  });

  it("keeps an upstream raw text that is not JSON", () => {
    const body = JSON.stringify({ error: { message: "Provider returned error", metadata: { raw: "quota exceeded" } } });

    expect(readProviderError(apiError({ statusCode: 429, responseBody: body }))?.message).toBe("Provider returned error: quota exceeded");
  });

  it("puts the message on one line of at most 300 characters", () => {
    const message = readProviderError(apiError({ statusCode: 400, message: `first\n\nsecond ${"x".repeat(400)}` }))?.message ?? "";

    expect(message).toHaveLength(300);
    expect(message.startsWith("first second x")).toBe(true);
    expect(message.endsWith("…")).toBe(true);
  });

  it("gives another AI SDK error's message without a status", () => {
    const error = new RetryError({ message: "no attempts", reason: "abort", errors: [] });

    expect(readProviderError(error)).toEqual({ statusCode: null, retryable: false, message: "no attempts" });
  });

  it("gives nothing for an error that is not the AI SDK's", () => {
    expect(readProviderError(new Error("bug"))).toBeNull();
  });
});
