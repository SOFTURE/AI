// Asks the app's model for a draft's text: plain text becomes the body; a kind with an output schema gets
// structured output, turned into the title and body by its `toDraft`.
import { err, ok, type Result } from "@softure-ai/core";
import type { LlmErrorCode } from "@softure-ai/llm";
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH } from "../contract.js";
import type { DraftKind, DraftPrompt, DraftRevisionInput, DraftsLlm } from "../options.js";

/** What the model wrote, cleaned: a title only when non-empty, a body within the limits. */
export interface GeneratedText {
  readonly title: string | null;
  readonly body: string;
  readonly model: string;
}

/** The revision prompt when the kind has none of its own: the first prompt, the current draft and the feedback. */
export function buildDefaultRevisionPrompt(input: DraftRevisionInput): DraftPrompt {
  const current = input.title === null ? input.body : `Subject: ${input.title}\n\n${input.body}`;
  const prompt = [
    input.original.prompt,
    "",
    "Here is the current draft:",
    "<draft>",
    current,
    "</draft>",
    "",
    "Rewrite the draft according to this request, keeping everything the request does not mention:",
    "<request>",
    input.feedback,
    "</request>",
  ].join("\n");
  return input.original.system === undefined ? { prompt } : { system: input.original.system, prompt };
}

/** Calls the model for `prompt` the way `kind` asks; `drafts.invalid_output` when the text is empty or too long. */
export async function generateDraftText(
  llm: DraftsLlm,
  kind: DraftKind<unknown>,
  prompt: DraftPrompt,
  attributes: Readonly<Record<string, string>>,
): Promise<Result<GeneratedText, LlmErrorCode | "drafts.invalid_output">> {
  const request = {
    ...(prompt.system === undefined ? {} : { system: prompt.system }),
    prompt: prompt.prompt,
    ...(kind.maxOutputTokens === undefined ? {} : { maxOutputTokens: kind.maxOutputTokens }),
    attributes,
  };
  if (kind.output === undefined) {
    const answer = await llm.generateText({ ...request, maxChars: MAX_BODY_LENGTH });
    if (!answer.ok) return answer;
    return toGenerated({ body: answer.value.text }, answer.value.model);
  }
  const answer = await llm.generateStructured({ ...request, schema: kind.output.schema });
  if (!answer.ok) return answer;
  return toGenerated(kind.output.toDraft(answer.value.output), answer.value.model);
}

function toGenerated(text: { readonly title?: string | null; readonly body: string }, model: string): Result<GeneratedText, "drafts.invalid_output"> {
  const body = text.body.trim();
  const title = text.title?.trim() ?? "";
  if (body.length === 0 || body.length > MAX_BODY_LENGTH || title.length > MAX_TITLE_LENGTH) return err("drafts.invalid_output");
  return ok({ title: title.length === 0 ? null : title, body, model: model.slice(0, 200) });
}
