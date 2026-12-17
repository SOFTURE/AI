// Rates and checks: the provider group the ledger stores, the bounce / reply / complaint events, the daily counts per
// group, the grades at the thresholds and the sample floor, and the refresh that stores checks and alerts once.
import { getRecipientKey } from "@softure-ai/mailing/server";
import {
  DEFAULT_DELIVERABILITY_THRESHOLDS,
  getDeliverabilityCounts,
  getRates,
  getRecipientGroup,
  gradeCeiling,
  gradeFloor,
  listDeliverabilityChecks,
  recordBounce,
  recordComplaint,
  recordReply,
  refreshDeliverability,
  sumCounts,
  type DeliverabilityAlert,
  type RefreshDeliverabilityOptions,
} from "@softure-ai/mailing/deliverability";
import { deliverOnce, isSuppressed } from "@softure-ai/mailing/server";
import { fakeMailProvider } from "@softure-ai/mailing/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tableResolver } from "./deliverability-support.js";
import { createConfig, createTestMailing, MAIL, NOW, type TestMailing } from "./support.js";

const DAY = "2026-10-03";

/** Writes `count` sent ledger rows for `group`, finished at `at`. */
async function seedSends(test: TestMailing, group: string | null, count: number, at: Date = NOW): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await test.database.client.query(
      "INSERT INTO mailing.deliveries (scope, recipient_key, kind, status, attempts, claimed_at, finished_at, provider_message_id, recipient_group, created_at) VALUES ($1, $2, 'transactional', 'sent', 1, $3, $3, 'id', $4, $3)",
      [`seed:${String(group)}:${String(at.getTime())}:${String(index)}`, getRecipientKey(`r${String(index)}@example.org`), at, group],
    );
  }
}

describe("getRecipientGroup", () => {
  it.each([
    ["ada@gmail.com", "gmail"],
    ["ada@GoogleMail.com", "gmail"],
    ["ada@hotmail.com", "outlook"],
    ["ada@icloud.com", "icloud"],
    ["ada@yahoo.com", "yahoo"],
    ["ada@wp.pl", "free-mail"],
    ["ada@gmx.de", "free-mail"],
    ["ada@mail.example.com", "own"],
    ["ada@business.example", "other"],
  ])("puts %s in %s", (address, group) => {
    expect(getRecipientGroup(address, { ownDomains: ["mail.example.com"] })).toBe(group);
  });

  it("uses the app's groups instead of the defaults", () => {
    expect(getRecipientGroup("ada@seznam.cz", { groups: { czech: ["seznam.cz"] } })).toBe("czech");
    expect(getRecipientGroup("ada@gmail.com", { groups: { czech: ["seznam.cz"] } })).toBe("other");
  });
});

describe("deliverability rates", () => {
  let test: TestMailing;

  beforeEach(async () => {
    test = await createTestMailing(createConfig(fakeMailProvider(), { recipientGroups: { gmail: ["gmail.com"], regional: ["wp.pl"] } }));
  });
  afterEach(async () => {
    await test.database.close();
  });

  it("stores the recipient's group with the delivery, from the app's groups and its own domains", async () => {
    await deliverOnce(test.ctx, { scope: "outreach:1", mail: { ...MAIL, to: "ada@gmail.com" } });
    await deliverOnce(test.ctx, { scope: "outreach:2", mail: { ...MAIL, to: "ada@wp.pl" } });
    await deliverOnce(test.ctx, { scope: "outreach:3", mail: { ...MAIL, to: "ops@mail.example.com" } });
    await deliverOnce(test.ctx, { scope: "outreach:4", mail: MAIL });
    const rows = await test.database.client.query<{ scope: string; recipient_group: string }>("SELECT scope, recipient_group FROM mailing.deliveries ORDER BY scope");
    expect(rows.rows.map((row) => [row.scope, row.recipient_group])).toEqual([
      ["outreach:1", "gmail"],
      ["outreach:2", "regional"],
      ["outreach:3", "own"],
      ["outreach:4", "other"],
    ]);
  });

  it("refuses groups named own or other in the options", () => {
    expect(() => createConfig(fakeMailProvider(), { recipientGroups: { own: ["example.org"] } })).toThrow(/own or other/);
  });

  it("records each event once per kind, scope and recipient, and suppresses after a hard bounce or a complaint", async () => {
    expect(await recordBounce(test.ctx, { to: "ada@gmail.com", scope: "outreach:1", type: "soft" })).toBe(true);
    expect(await isSuppressed(test.ctx, "ada@gmail.com")).toBe(false);
    expect(await recordBounce(test.ctx, { to: "ada@gmail.com", scope: "outreach:1", type: "hard" })).toBe(false);
    expect(await recordBounce(test.ctx, { to: "bob@gmail.com", scope: "outreach:1", type: "hard" })).toBe(true);
    expect(await isSuppressed(test.ctx, "bob@gmail.com")).toBe(true);
    const bounced = await test.database.client.query<{ source: string }>("SELECT source FROM mailing.suppressions WHERE recipient_key = $1", [getRecipientKey("bob@gmail.com")]);
    expect(bounced.rows).toEqual([{ source: "bounce" }]);
    expect(await recordReply(test.ctx, { to: "ada@gmail.com", scope: "outreach:1" })).toBe(true);
    expect(await recordReply(test.ctx, { to: " ADA@gmail.com", scope: "outreach:1" })).toBe(false);
    expect(await recordComplaint(test.ctx, { to: "eve@wp.pl", scope: "outreach:2", suppress: false })).toBe(true);
    expect(await isSuppressed(test.ctx, "eve@wp.pl")).toBe(false);
    await expect(recordReply(test.ctx, { to: "ada@gmail.com", scope: "Not A Scope" })).rejects.toThrow(/scope "Not A Scope"/);
  });

  it("counts sends and events per local day and group, leaving imported history out", async () => {
    await seedSends(test, "gmail", 3);
    await seedSends(test, null, 1);
    await seedSends(test, "gmail", 2, new Date("2026-10-02T12:00:00Z"));
    await test.database.client.query(`UPDATE mailing.deliveries SET imported_at = finished_at WHERE scope = 'seed:gmail:${String(NOW.getTime())}:2'`);
    await recordBounce(test.ctx, { to: "r0-gmail@gmail.com", scope: "seed:gmail:0", type: "hard" });
    await recordReply(test.ctx, { to: "r1-gmail@gmail.com", scope: "seed:gmail:1" });
    await recordComplaint(test.ctx, { to: "x@wp.pl", scope: "seed:x:1" });
    const days = await getDeliverabilityCounts(test.ctx, { from: new Date("2026-10-01T00:00:00Z"), to: new Date("2026-10-04T00:00:00Z") });
    expect(days).toEqual([
      { day: "2026-10-02", group: "gmail", sent: 2, bounces: 0, hardBounces: 0, replies: 0, complaints: 0 },
      { day: DAY, group: "gmail", sent: 2, bounces: 1, hardBounces: 1, replies: 1, complaints: 0 },
      { day: DAY, group: "regional", sent: 0, bounces: 0, hardBounces: 0, replies: 0, complaints: 1 },
      { day: DAY, group: "unknown", sent: 1, bounces: 0, hardBounces: 0, replies: 0, complaints: 0 },
    ]);
    expect(getRates(sumCounts(days.filter((day) => day.day === DAY)))).toEqual({ bounceRate: 1 / 3, replyRate: 1 / 3, complaintRate: 1 / 3 });
    expect(getRates(sumCounts([]))).toEqual({ bounceRate: null, replyRate: null, complaintRate: null });
  });

  it("cuts days in the app's time zone", async () => {
    await seedSends(test, "gmail", 1, new Date("2026-10-02T23:30:00Z"));
    const days = await getDeliverabilityCounts(test.ctx, { from: new Date("2026-10-01T00:00:00Z"), to: new Date("2026-10-04T00:00:00Z"), timeZone: "Europe/Warsaw" });
    expect(days.map((day) => day.day)).toEqual([DAY]);
  });
});

describe("grading", () => {
  const { bounceRate, replyRate, dmarcPassRate, minSample } = DEFAULT_DELIVERABILITY_THRESHOLDS;

  it.each([
    [0.019, "ok"],
    [0.02, "warn"],
    [0.049, "warn"],
    [0.05, "bad"],
  ])("grades a bounce rate of %s as %s", (value, grade) => {
    expect(gradeCeiling(value, 100, bounceRate, minSample)).toBe(grade);
  });

  it("grades n/a below the sample floor and without a value, whatever the rate", () => {
    expect(gradeCeiling(0.5, 49, bounceRate, minSample)).toBe("n/a");
    expect(gradeCeiling(null, 500, bounceRate, minSample)).toBe("n/a");
    expect(gradeCeiling(0.5, 50, bounceRate, minSample)).toBe("bad");
    expect(gradeFloor(0.1, 10, dmarcPassRate, minSample)).toBe("n/a");
  });

  it.each([
    [0.99, "ok"],
    [0.979, "warn"],
    [0.9, "warn"],
    [0.899, "bad"],
  ])("grades a DMARC pass rate of %s as %s", (value, grade) => {
    expect(gradeFloor(value, 100, dmarcPassRate, minSample)).toBe(grade);
  });

  it("never grades a low reply rate bad by default", () => {
    expect(gradeFloor(0, 1000, replyRate, minSample)).toBe("warn");
  });
});

describe("refreshDeliverability", () => {
  let test: TestMailing;
  const healthyDns = {
    resolveTxt: tableResolver<string[]>({
      "mail.example.com": [["v=spf1 include:_spf.google.com ~all"]],
      "google._domainkey.mail.example.com": [["v=DKIM1; k=rsa; p=MIGfMA0"]],
      "_dmarc.mail.example.com": [["v=DMARC1; p=quarantine"]],
    }),
    dkimSelectors: ["google"],
  };
  const healthyLists = { "dbltest.com.dbl.spamhaus.org": ["127.0.1.2"], "test.surbl.org.multi.surbl.org": ["127.0.0.64"], "2.0.0.127.zen.spamhaus.org": ["127.0.0.2"] };

  beforeEach(async () => {
    test = await createTestMailing();
  });
  afterEach(async () => {
    await test.database.close();
  });

  function options(overrides: Partial<RefreshDeliverabilityOptions> = {}): RefreshDeliverabilityOptions {
    return { dns: healthyDns, resolve4: tableResolver(healthyLists), ...overrides };
  }

  it("stores DNS, blocklist, rate and DMARC checks for the sender domains, the worst first", async () => {
    const hourAgo = new Date(NOW.getTime() - 60 * 60_000);
    await seedSends(test, "gmail", 60, hourAgo);
    for (let index = 0; index < 2; index += 1) await recordBounce(test.ctx, { to: `r${String(index)}@gmail.com`, scope: `seed:gmail:${String(index)}`, type: "hard", at: hourAgo });
    const summary = await refreshDeliverability(test.ctx, options());
    const checks = Object.fromEntries(summary.checks.map((check) => [check.checkId, [check.status, check.finding, check.value, check.sample]]));
    expect(checks).toEqual({
      "dns:mail.example.com:spf": ["ok", "found", null, null],
      "dns:mail.example.com:dkim": ["ok", "found", null, null],
      "dns:mail.example.com:dmarc": ["ok", "found", null, null],
      "blocklist:spamhaus-dbl:mail.example.com": ["ok", "not-listed", null, null],
      "blocklist:surbl:mail.example.com": ["ok", "not-listed", null, null],
      "rate:all:bounce": ["warn", "rate", 2 / 60, 60],
      "rate:all:complaint": ["ok", "rate", 0, 60],
      "rate:all:reply": ["warn", "rate", 0, 60],
      "rate:gmail:bounce": ["warn", "rate", 2 / 60, 60],
      "rate:gmail:complaint": ["ok", "rate", 0, 60],
      "rate:gmail:reply": ["warn", "rate", 0, 60],
      "dmarc:mail.example.com:pass-rate": ["n/a", "rate", null, 0],
    });
    expect(summary.checks[0]?.status).toBe("warn");
    expect(summary.alerts).toEqual([]);
  });

  it("alerts once when a check turns bad, not again while it stays bad, and again after it recovered", async () => {
    const onDeliverabilityAlert = vi.fn<(alert: DeliverabilityAlert) => Promise<void>>(() => Promise.resolve());
    const listed = tableResolver({ ...healthyLists, "mail.example.com.dbl.spamhaus.org": ["127.0.1.102"] });
    await refreshDeliverability(test.ctx, options({ onDeliverabilityAlert, blocklistTtlMs: 0 }));
    expect(onDeliverabilityAlert).not.toHaveBeenCalled();
    test.clock.advance(60_000);
    const first = await refreshDeliverability(test.ctx, options({ onDeliverabilityAlert, resolve4: listed, blocklistTtlMs: 0 }));
    expect(first.alerts).toEqual([
      { checkId: "blocklist:spamhaus-dbl:mail.example.com", area: "blocklist", subject: "mail.example.com", name: "spamhaus-dbl", finding: "listed", previousStatus: "ok", value: null, sample: null },
    ]);
    expect(onDeliverabilityAlert).toHaveBeenCalledTimes(1);
    const stored = (await listDeliverabilityChecks(test.ctx)).find((check) => check.checkId === "blocklist:spamhaus-dbl:mail.example.com");
    expect(stored).toMatchObject({ status: "bad", changedAt: new Date(NOW.getTime() + 60_000) });
    test.clock.advance(60_000);
    await refreshDeliverability(test.ctx, options({ onDeliverabilityAlert, resolve4: listed, blocklistTtlMs: 0 }));
    expect(onDeliverabilityAlert).toHaveBeenCalledTimes(1);
    await refreshDeliverability(test.ctx, options({ onDeliverabilityAlert, blocklistTtlMs: 0 }));
    await refreshDeliverability(test.ctx, options({ onDeliverabilityAlert, resolve4: listed, blocklistTtlMs: 0 }));
    expect(onDeliverabilityAlert).toHaveBeenCalledTimes(2);
  });

  it("stores nothing when the alert hook fails, so the next run alerts again", async () => {
    const failing = vi.fn(() => Promise.reject(new Error("channel down")));
    const missingDmarc = { ...healthyDns, resolveTxt: tableResolver<string[]>({ "mail.example.com": [["v=spf1 include:_spf.google.com ~all"]], "google._domainkey.mail.example.com": [["v=DKIM1; p=MIG"]] }) };
    await expect(refreshDeliverability(test.ctx, options({ dns: missingDmarc, onDeliverabilityAlert: failing }))).rejects.toThrow("channel down");
    expect(await listDeliverabilityChecks(test.ctx)).toEqual([]);
    const onDeliverabilityAlert = vi.fn(() => Promise.resolve());
    await refreshDeliverability(test.ctx, options({ dns: missingDmarc, onDeliverabilityAlert }));
    expect(onDeliverabilityAlert).toHaveBeenCalledWith(expect.objectContaining({ checkId: "dns:mail.example.com:dmarc", finding: "missing", previousStatus: null }), test.ctx);
  });

  it("reuses a blocklist answer younger than the TTL and keeps its check time", async () => {
    const resolve4 = vi.fn(tableResolver(healthyLists));
    await refreshDeliverability(test.ctx, options({ resolve4 }));
    const calls = resolve4.mock.calls.length;
    test.clock.advance(60_000);
    await refreshDeliverability(test.ctx, options({ resolve4 }));
    expect(resolve4.mock.calls.length).toBe(calls);
    const stored = (await listDeliverabilityChecks(test.ctx)).find((check) => check.checkId === "blocklist:surbl:mail.example.com");
    expect(stored).toMatchObject({ status: "ok", finding: "not-listed", checkedAt: NOW });
  });

  it("reads a list that refuses the resolver as unknown and drops checks of a domain no longer sent from", async () => {
    await refreshDeliverability(test.ctx, options({ domains: ["old.example.com", "mail.example.com"], blocklists: [] }));
    const summary = await refreshDeliverability(test.ctx, options({ resolve4: tableResolver({ "dbltest.com.dbl.spamhaus.org": ["127.255.255.254"] }) }));
    expect(summary.checks.filter((check) => check.subject === "old.example.com")).toEqual([]);
    expect(summary.checks.find((check) => check.checkId === "blocklist:spamhaus-dbl:mail.example.com")).toMatchObject({ status: "unknown", finding: "refused" });
  });
});
