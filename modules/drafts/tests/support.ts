// Shared setup: an app configuration with jobs and drafts, a scripted model, a recording send hook and a migrated
// PGlite database.
import { createTestClock, defineSoftureConfig, ok, type SoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { drafts, type Draft, type DraftSendResult, type DraftsOptionsInput } from "@softure-ai/drafts";
import { draftsJobQueues, draftsJobSchedules } from "@softure-ai/drafts/jobs";
import type { DraftsContext } from "@softure-ai/drafts/server";
import { jobs } from "@softure-ai/jobs";
import { createLlm } from "@softure-ai/llm";
import { fakeModel, type FakeModel, type FakeResponse } from "@softure-ai/llm/testing";
import { z } from "zod";

/** Wednesday 2026-10-21, 10:00 in Warsaw (08:00 UTC, summer time). */
export const NOW = new Date("2026-10-21T08:00:00Z");
export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;

export const replySchema = z.object({ subject: z.string(), text: z.string() });

export interface SendRecorder {
  readonly sent: Draft[];
  /** The answer of the next sends; default sent with the external id `msg-<n>`. */
  respond: (draft: Draft) => DraftSendResult | Promise<DraftSendResult>;
}

export interface TestDrafts {
  readonly ctx: DraftsContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
  readonly model: FakeModel;
  readonly sends: SendRecorder;
  readonly reminders: Draft[];
}

export interface TestDraftsOptions {
  /** The model's scripted answers, in order; the last repeats. */
  readonly answers?: [FakeResponse, ...FakeResponse[]];
  readonly options?: Partial<DraftsOptionsInput>;
}

export function createConfig(options: DraftsOptionsInput): SoftureConfig {
  return defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "Europe/Warsaw",
    appOrigin: "https://app.example.com",
    modules: [jobs({ queues: { ...draftsJobQueues }, schedules: { ...draftsJobSchedules } }), drafts(options)],
  });
}

export async function createTestDrafts({ answers = [{ kind: "text", text: "Hello, thanks for your message." }], options = {} }: TestDraftsOptions = {}): Promise<TestDrafts> {
  const model = fakeModel(...answers);
  const clock = createTestClock(NOW);
  const sends: SendRecorder = {
    sent: [],
    respond: () => ok({ externalId: `msg-${sends.sent.length}` }),
  };
  const reminders: Draft[] = [];
  const config = createConfig({
    llm: createLlm({ model, clock }),
    kinds: {
      reply: { buildPrompt: ({ context }) => ({ system: "You answer customer mail.", prompt: `Answer this message: ${String(context.message)}` }) },
      outreach: {
        buildPrompt: ({ subjectId }) => ({ prompt: `Write a first message to ${subjectId}.` }),
        output: { schema: replySchema, toDraft: (output: z.infer<typeof replySchema>) => ({ title: output.subject, body: output.text }) },
      },
    },
    onApproved: async (draft) => {
      sends.sent.push(draft);
      return sends.respond(draft);
    },
    onReminderDue: (draft) => {
      reminders.push(draft);
      return Promise.resolve();
    },
    ...options,
  } as DraftsOptionsInput);
  const database = await createTestDatabase(config.modules);
  return { ctx: { db: database.db, clock, config }, clock, database, model, sends, reminders };
}

/** The prompt text the model got on call `index`. */
export function getPromptText(model: FakeModel, index: number): string {
  return JSON.stringify(model.doGenerateCalls[index]?.prompt ?? null);
}
