// Mailboxes: a mail picks a named sending account, which brings its own provider and address; an unknown mailbox or
// a mailbox together with a sender sends nothing.
import { mailing, type MailProvider, type OutgoingMail, type ProviderMessage } from "@softure-ai/mailing";
import { deliverOnce, sendMail, validateMail } from "@softure-ai/mailing/server";
import { fakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createConfig, createTestMailing, FROM, MAIL, REPLY_TO } from "./support.js";

const ANN = "Ann Smith <ann@example.org>";

function createProvider(name: string) {
  const calls: ProviderMessage[] = [];
  const provider: MailProvider = {
    name,
    send: (message) => {
      calls.push(message);
      return Promise.resolve({ status: "sent", id: `${name}-1` });
    },
  };
  return { provider, calls };
}

describe("mailboxes", () => {
  let log: MockInstance<typeof console.error>;

  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    log.mockRestore();
  });

  it("sends through the mailbox's provider from its address", async () => {
    const main = createProvider("main");
    const personal = createProvider("personal");
    const config = createConfig(main.provider, { mailboxes: { sales: { from: ANN, provider: personal.provider } } });
    expect(await sendMail({ config }, { ...MAIL, mailbox: "sales" })).toEqual({ ok: true, value: { id: "personal-1", provider: "personal" } });
    expect(personal.calls).toEqual([{ ...MAIL, from: ANN, replyTo: REPLY_TO, html: null, headers: {}, idempotencyKey: null }]);
    expect(main.calls).toEqual([]);
  });

  it("keeps the configured provider for a mail without a mailbox", async () => {
    const main = createProvider("main");
    const personal = createProvider("personal");
    const config = createConfig(main.provider, { mailboxes: { sales: { from: ANN, provider: personal.provider } } });
    await sendMail({ config }, MAIL);
    expect(main.calls.map((call) => call.from)).toEqual([FROM]);
    expect(personal.calls).toEqual([]);
  });

  it.each<[string, Partial<OutgoingMail>]>([
    ["an unknown mailbox", { mailbox: "support" }],
    ["a mailbox inherited from Object", { mailbox: "constructor" }],
  ])("refuses %s as invalid_input with fields=mailbox", async (_case, change) => {
    const main = createProvider("main");
    const config = createConfig(main.provider, { mailboxes: { sales: { from: ANN, provider: createProvider("personal").provider } } });
    expect(await sendMail({ config }, { ...MAIL, ...change })).toEqual({ ok: false, error: "mailing.invalid_input" });
    expect(main.calls).toEqual([]);
    expect(log.mock.calls.join(" ")).toContain("fields=mailbox");
  });

  it("refuses a mail that names both a mailbox and a sender", () => {
    expect(validateMail({ ...MAIL, mailbox: "sales", sender: "alerts" })).toEqual({ ok: false, fields: ["mailbox"] });
  });

  it("refuses a mailbox id of the wrong shape in the config", () => {
    expect(() => mailing({ from: FROM, provider: fakeMailProvider(), mailboxes: { "bad id": { from: ANN, provider: fakeMailProvider() } } })).toThrow(/mailboxes/);
  });

  it("delivers once through a mailbox", async () => {
    const personal = fakeMailProvider();
    const test = await createTestMailing(createConfig(fakeMailProvider(), { mailboxes: { sales: { from: ANN, provider: personal } } }));
    try {
      expect(await deliverOnce(test.ctx, { scope: "app.intro:1", mail: { ...MAIL, mailbox: "sales" } })).toMatchObject({ status: "sent" });
      expect(personal.sent.map((message) => message.from)).toEqual([ANN]);
    } finally {
      await test.database.close();
    }
  });
});
