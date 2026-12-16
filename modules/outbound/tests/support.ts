// Shared test setup: a configuration with jobs, mailing and outbound on a fake mailbox, and a migrated PGlite database.
import { createTestClock, defineSoftureConfig, type SoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { jobs } from "@softure-ai/jobs";
import { mailing } from "@softure-ai/mailing";
import { fakeMailProvider } from "@softure-ai/mailing/testing";
import { outbound, type OutboundContext, type OutboundOptionsInput } from "@softure-ai/outbound";
import { createFakeMailbox, type FakeMailbox } from "@softure-ai/outbound/testing";

export const FROM = "Ann Smith <ann@example.com>";
/** Wednesday 2026-12-16, 12:59 in Warsaw: the last minute of the window, when the whole day's cap is due. */
export const END_OF_WINDOW = new Date("2026-12-16T11:59:00Z");
/** The same Wednesday, 07:00 in Warsaw: before the window. */
export const BEFORE_WINDOW = new Date("2026-12-16T06:00:00Z");

export interface TestOutbound {
  readonly ctx: OutboundContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
  readonly config: SoftureConfig;
  readonly mailbox: FakeMailbox;
}

export interface TestOutboundOptions {
  readonly now?: Date;
  readonly mailbox?: Partial<OutboundOptionsInput["mailboxes"][number]>;
  readonly outbound?: Partial<Omit<OutboundOptionsInput, "mailboxes">>;
  /** The fake mailbox replaces every Message-ID, as Gmail does. */
  readonly replaceMessageId?: boolean;
}

export async function createTestOutbound(options: TestOutboundOptions = {}): Promise<TestOutbound> {
  const mailbox = createFakeMailbox({ replaceMessageId: options.replaceMessageId ?? false });
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "UTC",
    appOrigin: "https://app.example.com",
    modules: [
      jobs({ queues: { "outbound.dispatch": {}, "outbound.sync": {} } }),
      mailing({ from: FROM, provider: fakeMailProvider() }),
      outbound({
        mailboxes: [
          {
            id: "sales",
            from: FROM,
            provider: mailbox,
            timeZone: "Europe/Warsaw",
            window: { start: "08:00", end: "13:00", days: [1, 2, 3, 4] },
            dailyCap: 30,
            warmup: [],
            ...options.mailbox,
          },
        ],
        ...options.outbound,
      }),
    ],
  });
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(options.now ?? END_OF_WINDOW);
  return { ctx: { db: database.db, clock, config }, clock, database, config, mailbox };
}

export interface MessageRow {
  id: string;
  scope: string;
  status: string;
  attempts: number;
  reason: string | null;
  sent_on: string | null;
  provider_thread_id: string | null;
  rfc_message_id: string;
  not_before: Date;
}

export async function listMessages(test: TestOutbound): Promise<MessageRow[]> {
  const result = await test.database.client.query<MessageRow>(
    "SELECT id, scope, status, attempts, reason, sent_on::text, provider_thread_id, rfc_message_id, not_before FROM outbound.messages ORDER BY created_at, scope, to_address",
  );
  return result.rows;
}
