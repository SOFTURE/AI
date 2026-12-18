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

describe("mailbox pacing", () => {
  const provider = fakeMailProvider();
  const create = (pacing: Record<string, unknown>) => () => mailing({ from: FROM, provider, mailboxes: { sales: { from: ANN, provider, pacing: pacing as never } } });

  it("fills the window, the warm-up and the gap with their defaults", () => {
    const options = mailing({ from: FROM, provider, mailboxes: { sales: { from: ANN, provider, pacing: { timeZone: "Europe/Warsaw", dailyCap: 30 } } } }).options as {
      mailboxes: Record<string, { pacing: unknown }>;
      outreach: unknown;
    };
    expect(options.mailboxes.sales?.pacing).toEqual({
      timeZone: "Europe/Warsaw",
      window: { start: "09:00", end: "16:00", days: [1, 2, 3, 4, 5] },
      dailyCap: 30,
      warmup: [
        { untilDay: 3, cap: 5 },
        { untilDay: 7, cap: 10 },
        { untilDay: 14, cap: 20 },
      ],
      minGapMinutes: 3,
      holidays: [],
    });
    expect(options.outreach).toEqual({ cooldownDays: 90, quoteMarkers: [], optOutPatterns: [] });
  });

  it("refuses an unknown time zone, a window that ends before it starts, a repeated weekday and a shrinking warm-up", () => {
    expect(create({ timeZone: "Mars/Olympus", dailyCap: 5 })).toThrow(/IANA time zone/);
    expect(create({ timeZone: "UTC", dailyCap: 5, window: { start: "16:00", end: "09:00" } })).toThrow(/must be after start/);
    expect(create({ timeZone: "UTC", dailyCap: 5, window: { start: "09:00", end: "16:00", days: [1, 1] } })).toThrow(/each weekday once/);
    expect(create({ timeZone: "UTC", dailyCap: 5, warmup: [{ untilDay: 7, cap: 5 }, { untilDay: 3, cap: 9 }] })).toThrow(/untilDay must grow/);
    expect(create({ timeZone: "UTC", dailyCap: 0 })).toThrow(/dailyCap/);
  });

  it("takes holidays as YYYY-MM-DD days and refuses any other form", () => {
    const options = mailing({ from: FROM, provider, mailboxes: { sales: { from: ANN, provider, pacing: { timeZone: "UTC", dailyCap: 5, holidays: ["2026-12-24", "2027-01-01"] } } } }).options as {
      mailboxes: Record<string, { pacing: { holidays: unknown } }>;
    };
    expect(options.mailboxes.sales?.pacing.holidays).toEqual(["2026-12-24", "2027-01-01"]);
    expect(create({ timeZone: "UTC", dailyCap: 5, holidays: ["24.12.2026"] })).toThrow(/YYYY-MM-DD day/);
    expect(create({ timeZone: "UTC", dailyCap: 5, holidays: ["2026-02-30"] })).toThrow(/YYYY-MM-DD day/);
    expect(create({ timeZone: "UTC", dailyCap: 5, holidays: ["2026-12-24T00:00:00Z"] })).toThrow(/YYYY-MM-DD day/);
  });
});
