// The AI judge on `@softure-ai/llm`: both entities as cards in the prompt, a structured yes / no / unsure answer
// with a short reason. A failed call is `unsure` with the error code as its reason, so the pair waits for a person.
import type { Llm } from "@softure-ai/llm";
import { z } from "zod";
import type { EntityCard, EntityJudge, JudgeRequest, JudgeVerdict } from "../contract.js";

const verdictSchema = z.object({
  verdict: z.enum(["yes", "no", "unsure"]),
  reason: z.string().max(1000),
});

export const DEFAULT_JUDGE_INSTRUCTIONS = [
  "You decide whether two records describe the same real-world business or place.",
  "Each record lists names, addresses, keys (domains, phones, emails, social handles, tax ids) and sources.",
  "Answer yes only when the evidence clearly points to one business, no when it clearly points to two",
  "(for example different branches, a different city, or a different line of business), and unsure otherwise.",
  "Give the reason in one or two short sentences.",
].join(" ");

export interface LlmJudgeOptions {
  /** Replaces the default system prompt, e.g. to say what kind of thing the records describe. */
  readonly instructions?: string;
  /** Upper limit of output tokens. Default 300. */
  readonly maxOutputTokens?: number;
  /** Passed to `onUsage` and `onCall` of the `Llm`, e.g. `{ step: "entity-judge" }`. */
  readonly attributes?: Readonly<Record<string, string>>;
}

/** Renders one side as plain text lines for the prompt. */
export function describeCard(label: string, card: EntityCard): string {
  const lines = [`${label}:`];
  if (card.names.length > 0) lines.push(`- names: ${card.names.join(" | ")}`);
  if (card.addresses.length > 0) lines.push(`- addresses: ${card.addresses.join(" | ")}`);
  for (const key of card.keys) lines.push(`- ${key.type}: ${key.value}`);
  if (card.points.length > 0) lines.push(`- coordinates: ${card.points.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join(" | ")}`);
  if (card.sources.length > 0) lines.push(`- sources: ${card.sources.join(", ")}`);
  return lines.join("\n");
}

/** A judge that asks the app's model. Each call is one `generateStructured`; the run's limit counts them. */
export function createLlmJudge(llm: Llm, options: LlmJudgeOptions = {}): EntityJudge {
  return async (request: JudgeRequest): Promise<JudgeVerdict> => {
    const prompt = [describeCard("Record A", request.left), describeCard("Record B", request.right), `Rule score: ${request.score.toFixed(2)} of 1.`].join("\n\n");
    const result = await llm.generateStructured({
      system: options.instructions ?? DEFAULT_JUDGE_INSTRUCTIONS,
      prompt,
      schema: verdictSchema,
      maxOutputTokens: options.maxOutputTokens ?? 300,
      ...(options.attributes === undefined ? {} : { attributes: options.attributes }),
    });
    if (!result.ok) return { verdict: "unsure", reason: `judge_failed: ${result.error}` };
    return result.value.output;
  };
}
