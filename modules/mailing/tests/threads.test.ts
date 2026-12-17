// Threads at the provider: a mail goes into a provider thread, the send answers the thread id and the real
// Message-ID, and the ledger asks a provider without idempotency keys before it sends a delivery again.
import { deliverOnce, getRecipientKey, sendMail } from "@softure-ai/mailing/server";
import { fakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createConfig, createTestMailing, MAIL, NOW, type TestMailing } from "./support.js";

const SCOPE = "app.intro:1";

async function claimAgain(test: TestMailing): Promise<void> {
  // The first send went out but its answer was lost: the claim stays open and goes stale.
  await test.database.client.query("UPDATE mailing.deliveries SET status = 'claimed', claimed_at = $1, provider_message_id = NULL, finished_at = NULL", [
    new Date(NOW.getTime() - 60 * 60_000),
  ]);
}

describe("threads at the provider", () => {
  let test: TestMailing | undefined;
  afterEach(async () => {
    await test?.database.close();
    test = undefined;
  });

  it("hands the thread id to the provider and answers its thread and Message-ID", async () => {
    const provider = fakeMailProvider({ threads: true });
    const result = await sendMail({ config: createConfig(provider) }, { ...MAIL, threadId: "thread-7", headers: { "In-Reply-To": "<a@example.com>" } });
    expect(result).toEqual({ ok: true, value: { id: provider.sent[0]?.id, provider: "fake", threadId: "thread-7", messageId: "fake-1@mail.example.net" } });
    expect(provider.sent[0]).toMatchObject({ threadId: "thread-7", headers: { "In-Reply-To": "<a@example.com>" } });
  });

  it("leaves threadId out of the provider message when the mail names none", async () => {
    const provider = fakeMailProvider();
    await sendMail({ config: createConfig(provider) }, MAIL);
    expect(provider.sent[0]).not.toHaveProperty("threadId");
  });

  it("refuses a malformed thread id as invalid_input", async () => {
    const provider = fakeMailProvider();
    expect(await sendMail({ config: createConfig(provider) }, { ...MAIL, threadId: "a b" })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(provider.sent).toEqual([]);
  });

  it("answers the thread and Message-ID through deliverOnce", async () => {
    test = await createTestMailing(createConfig(fakeMailProvider({ threads: true })));
    expect(await deliverOnce(test.ctx, { scope: SCOPE, mail: MAIL })).toMatchObject({ status: "sent", threadId: "thread-1", messageId: "fake-1@mail.example.net" });
  });

  it("closes a retaken delivery as sent when the provider finds it, without sending again", async () => {
    const provider = fakeMailProvider({ threads: true, idempotencyKeys: false, findSent: true });
    test = await createTestMailing(createConfig(provider));
    await deliverOnce(test.ctx, { scope: SCOPE, mail: MAIL });
    await claimAgain(test);
    const outcome = await deliverOnce(test.ctx, { scope: SCOPE, mail: MAIL });
    expect(outcome).toEqual({ status: "sent", id: provider.sent[0]?.id, threadId: "thread-1", messageId: "fake-1@mail.example.net" });
    expect(provider.sent).toHaveLength(1);
    const rows = await test.database.client.query<{ status: string; attempts: number; provider_message_id: string }>("SELECT status, attempts, provider_message_id FROM mailing.deliveries");
    expect(rows.rows).toEqual([{ status: "sent", attempts: 2, provider_message_id: provider.sent[0]?.id }]);
  });

  it("sends a retaken delivery when the provider has no such mail", async () => {
    const provider = fakeMailProvider({ idempotencyKeys: false, findSent: true });
    test = await createTestMailing(createConfig(provider));
    await test.database.client.query(
      "INSERT INTO mailing.deliveries (scope, recipient_key, kind, status, attempts, claimed_at, created_at) SELECT $1, $2, 'transactional', 'claimed', 1, $3, $3",
      [SCOPE, getRecipientKey(MAIL.to), new Date(NOW.getTime() - 60 * 60_000)],
    );
    expect(await deliverOnce(test.ctx, { scope: SCOPE, mail: MAIL })).toMatchObject({ status: "sent" });
    expect(provider.sent).toHaveLength(1);
  });

  it("does not ask the provider on a first attempt", async () => {
    let asked = 0;
    const provider = fakeMailProvider({ findSent: true });
    const findSent = provider.findSent?.bind(provider);
    test = await createTestMailing(
      createConfig({
        ...provider,
        findSent: (lookup, context) => {
          asked += 1;
          return findSent === undefined ? Promise.resolve({ status: "unknown" as const }) : findSent(lookup, context);
        },
      }),
    );
    await deliverOnce(test.ctx, { scope: SCOPE, mail: MAIL });
    expect(asked).toBe(0);
  });
});
