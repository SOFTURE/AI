// The jobs handlers: a queued run dispatches and syncs, and succeeds even when a mailbox stops early.
import type { JobHandlers } from "@softure-ai/jobs";
import { enqueueJob } from "@softure-ai/jobs/server";
import { runDueJobs } from "@softure-ai/jobs/testing";
import { defineOutboundDispatchHandler, defineOutboundSyncHandler } from "@softure-ai/outbound/jobs";
import { queueMessage } from "@softure-ai/outbound/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestOutbound, listMessages, type TestOutbound } from "./support.js";

const handlers: JobHandlers = {
  "outbound.dispatch": defineOutboundDispatchHandler(),
  "outbound.sync": defineOutboundSyncHandler(),
};

async function runQueue(test: TestOutbound, queue: string, payload: Record<string, unknown> = {}) {
  await enqueueJob(test.ctx, { queue, payload });
  return runDueJobs(test.ctx, { handlers, random: () => 0 });
}

describe("outbound jobs handlers", () => {
  let test: TestOutbound;
  afterEach(() => test.database.close());

  it("dispatches a due message and syncs replies", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    test = await createTestOutbound();
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Hi", text: "Hello" });
    expect(await runQueue(test, "outbound.dispatch")).toMatchObject({ succeeded: 1, failed: 0 });
    expect((await listMessages(test))[0]?.status).toBe("sent");
    expect(await runQueue(test, "outbound.sync", { mailbox: "sales" })).toMatchObject({ succeeded: 1, failed: 0 });
    const cursor = await test.database.client.query("SELECT mailbox FROM outbound.cursors");
    expect(cursor.rows).toEqual([{ mailbox: "sales" }]);
  });

  it("succeeds when the mailbox refuses the sender, keeping the message queued", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    test = await createTestOutbound();
    await queueMessage(test.ctx, { mailbox: "sales", scope: "campaign-7:first", to: "bob@example.org", subject: "Hi", text: "Hello" });
    test.mailbox.failNext("send", { ok: false, error: "outbound.mailbox_refused", httpStatus: 403 });
    expect(await runQueue(test, "outbound.dispatch")).toMatchObject({ succeeded: 1, failed: 0 });
    expect((await listMessages(test))[0]?.status).toBe("queued");
  });
});
