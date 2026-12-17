// The admin section of deliverability and its scheduled refresh: stored checks rendered in the app's copy, the worst
// first, and the jobs handler that runs the refresh.
import type { JobHandlerContext } from "@softure-ai/jobs";
import { mailingMessages } from "@softure-ai/mailing";
import { listDeliverabilityChecks } from "@softure-ai/mailing/deliverability";
import { defineDeliverabilityJobHandler, DELIVERABILITY_QUEUE, deliverabilityJobSchedules } from "@softure-ai/mailing/jobs";
import { DeliverabilityHealth, getDeliverabilityHealth, toDeliverabilityHealthRow } from "@softure-ai/mailing/next";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tableResolver } from "./deliverability-support.js";
import { createTestMailing, NOW, type TestMailing } from "./support.js";

const messages = mailingMessages.en;

describe("the deliverability section", () => {
  let test: TestMailing;

  beforeEach(async () => {
    test = await createTestMailing();
  });
  afterEach(async () => {
    await test.database.close();
  });

  it("says there are no checks before the first refresh", async () => {
    const rows = await getDeliverabilityHealth(test.ctx, messages);
    const html = renderToStaticMarkup(<DeliverabilityHealth rows={rows} messages={messages} />);
    expect(html).toContain(messages.deliverability.title);
    expect(html).toContain(messages.deliverability.empty);
  });

  it("lists the checks of a refresh, the worst first, in the app's copy", async () => {
    const handler = defineDeliverabilityJobHandler({
      dns: { resolveTxt: tableResolver<string[]>({ "mail.example.com": [["v=spf1 include:_spf.google.com ~all"]] }), dkimSelectors: ["google"] },
      resolve4: tableResolver({}),
    });
    const context = { db: test.ctx.db, clock: test.clock, config: test.config } as unknown as JobHandlerContext;
    expect(await handler.run({}, context)).toEqual({ ok: true, value: undefined });
    const rows = await getDeliverabilityHealth(test.ctx, messages);
    expect(rows.slice(0, 2).map((row) => [row.heading, row.statusLabel])).toEqual([
      ["dkim of mail.example.com", "Problem"],
      ["dmarc of mail.example.com", "Problem"],
    ]);
    const html = renderToStaticMarkup(<DeliverabilityHealth rows={rows} messages={messages} />);
    expect(html).toContain("sft:text-danger");
    expect(html).toContain("mail.example.com on spamhaus-dbl");
    expect(html).toContain("Finding: test-entry-missing");
  });

  it("formats a rate with its sample, and times in the app's zone", () => {
    const [check] = [
      { checkId: "rate:gmail:bounce", area: "rate", subject: "gmail", name: "bounce", status: "warn", finding: "rate", value: 0.0333, sample: 60, checkedAt: NOW, changedAt: NOW },
    ] as const;
    const row = toDeliverabilityHealthRow(check, messages, { locale: "en", timezone: "UTC" });
    expect(row).toEqual({
      checkId: "rate:gmail:bounce",
      heading: "bounce rate, gmail",
      status: "warn",
      statusLabel: "Warning",
      details: ["3.33% of 60", "Checked Oct 3, 2026, 8:00 AM", "Status since Oct 3, 2026, 8:00 AM"],
    });
  });

  it("schedules the refresh every six hours", async () => {
    expect(deliverabilityJobSchedules).toEqual({ [DELIVERABILITY_QUEUE]: { every: "6h" } });
    expect(await listDeliverabilityChecks(test.ctx)).toEqual([]);
  });
});
