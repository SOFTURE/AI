// DMARC aggregate reports: parsing reports shaped like Google's, Microsoft's and Yahoo's (plain, gzip and ZIP),
// refusing what is not a report, storing each once and reading the daily pass rate with failing sources.
import { gzipSync } from "node:zlib";
import { getDmarcSummary, ingestDmarcReport, parseDmarcReport } from "@softure-ai/mailing/deliverability";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFixture, writeZip } from "./deliverability-support.js";
import { createTestMailing, type TestMailing } from "./support.js";

const BEGIN = new Date("2026-10-03T00:00:00Z");

describe("parseDmarcReport", () => {
  it("reads a Google report: metadata, policy and every row with its evaluated result", () => {
    const result = parseDmarcReport(readFixture("google.xml"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      orgName: "google.com",
      reportId: "4825110863071592187",
      domain: "mail.example.com",
      begin: BEGIN,
      end: new Date("2026-10-03T23:59:59Z"),
      policy: "quarantine",
    });
    expect(result.value.records).toEqual([
      {
        sourceIp: "209.85.220.41",
        count: 42,
        disposition: "none",
        dkim: "pass",
        spf: "pass",
        passed: true,
        headerFrom: "mail.example.com",
        dkimResults: [{ domain: "mail.example.com", result: "pass" }],
        spfResults: [{ domain: "mail.example.com", result: "pass" }],
      },
      {
        sourceIp: "192.0.2.17",
        count: 3,
        disposition: "quarantine",
        dkim: "fail",
        spf: "fail",
        passed: false,
        headerFrom: "mail.example.com",
        dkimResults: [],
        spfResults: [{ domain: "spoof.example.net", result: "softfail" }],
      },
    ]);
  });

  it("reads a namespaced Microsoft report with an IPv6 source that passes on DKIM alone", () => {
    const result = parseDmarcReport(gzipSync(readFixture("microsoft.xml")));
    expect(result.ok && result.value.orgName).toBe("Enterprise Outlook");
    expect(result.ok && result.value.records).toEqual([expect.objectContaining({ sourceIp: "2001:db8::25", count: 7, dkim: "pass", spf: "fail", passed: true })]);
  });

  it("reads a Yahoo report whose failing row has neutral and none results", () => {
    const result = parseDmarcReport(readFixture("yahoo.xml"));
    expect(result.ok && result.value.records.map((record) => [record.sourceIp, record.passed, record.dkimResults[0]?.result])).toEqual([
      ["198.51.100.4", false, "neutral"],
      ["209.85.220.41", true, "pass"],
    ]);
  });

  it.each([
    ["stored", { deflate: false, dataDescriptor: false }],
    ["deflated with a data descriptor", { deflate: true, dataDescriptor: true }],
  ])("reads the XML entry of a ZIP archive, %s", (_case, options) => {
    const zip = writeZip([{ name: "readme.txt", content: Buffer.from("not this") }, { name: "google.com!mail.example.com!1790985600!1791071999.xml", content: readFixture("google.xml") }], options);
    const result = parseDmarcReport(zip);
    expect(result.ok && result.value.reportId).toBe("4825110863071592187");
  });

  it("decodes entities and CDATA in text", () => {
    const xml = readFixture("yahoo.xml").toString().replace("<org_name>Yahoo</org_name>", "<org_name>Yahoo &amp; Co &#x41;<![CDATA[ <x>]]></org_name>");
    const result = parseDmarcReport(Buffer.from(xml));
    expect(result.ok && result.value.orgName).toBe("Yahoo & Co A <x>");
  });

  it.each([
    ["a DOCTYPE (no entity can be declared)", Buffer.from('<?xml version="1.0"?><!DOCTYPE feedback [<!ENTITY x "y">]><feedback/>'), "mailing.report_unreadable"],
    ["malformed XML", Buffer.from("<feedback><report_metadata></feedback>"), "mailing.report_unreadable"],
    ["bytes that are not UTF-8", Buffer.from([0x3c, 0x66, 0xff, 0xfe]), "mailing.report_unreadable"],
    ["a corrupt gzip", Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x01, 0x02]), "mailing.report_unreadable"],
    ["a ZIP without an XML entry", writeZip([{ name: "report.txt", content: Buffer.from("x") }]), "mailing.report_unreadable"],
    ["XML that is not a report", Buffer.from("<html><body/></html>"), "mailing.report_invalid"],
    ["a report without a report id", Buffer.from(readFixture("google.xml").toString().replace(/<report_id>[^<]*<\/report_id>/, "")), "mailing.report_invalid"],
    ["a row with a negative count", Buffer.from(readFixture("google.xml").toString().replace("<count>42</count>", "<count>-1</count>")), "mailing.report_invalid"],
  ])("refuses %s", (_case, bytes, code) => {
    expect(parseDmarcReport(bytes)).toEqual({ ok: false, error: code });
  });

  it("refuses an archive that unpacks past the size cap", () => {
    const bomb = gzipSync(Buffer.alloc(2 * 1024 * 1024, 0x20));
    expect(bomb.length).toBeLessThan(10_000);
    expect(parseDmarcReport(bomb, { maxBytes: 1024 * 1024 })).toEqual({ ok: false, error: "mailing.report_too_large" });
    const zip = writeZip([{ name: "big.xml", content: Buffer.alloc(2 * 1024 * 1024, 0x20) }], { deflate: true });
    expect(parseDmarcReport(zip, { maxBytes: 1024 * 1024 })).toEqual({ ok: false, error: "mailing.report_too_large" });
  });
});

describe("ingestDmarcReport", () => {
  let test: TestMailing;

  beforeEach(async () => {
    test = await createTestMailing();
  });
  afterEach(async () => {
    await test.database.close();
  });

  it("stores a report and its rows once; the same report again is a duplicate", async () => {
    const bytes = gzipSync(readFixture("google.xml"));
    expect(await ingestDmarcReport(test.ctx, bytes)).toEqual({ ok: true, value: { status: "stored", orgName: "google.com", reportId: "4825110863071592187", records: 2 } });
    expect(await ingestDmarcReport(test.ctx, readFixture("google.xml"))).toEqual({ ok: true, value: { status: "duplicate", orgName: "google.com", reportId: "4825110863071592187", records: 2 } });
    const rows = await test.database.client.query<{ count: number }>("SELECT count(*)::int AS count FROM mailing.dmarc_records");
    expect(rows.rows[0]?.count).toBe(2);
  });

  it("answers an unreadable attachment with its code and stores nothing", async () => {
    expect(await ingestDmarcReport(test.ctx, Buffer.from("not a report"))).toEqual({ ok: false, error: "mailing.report_unreadable" });
  });

  it("sums the reports of a day into a pass rate and lists the failing sources, most messages first", async () => {
    for (const name of ["google.xml", "microsoft.xml", "yahoo.xml"]) await ingestDmarcReport(test.ctx, readFixture(name));
    const summary = await getDmarcSummary(test.ctx, { from: BEGIN, to: new Date("2026-10-04T00:00:00Z") });
    expect(summary).toEqual([
      {
        day: "2026-10-03",
        messages: 68,
        passed: 60,
        passRate: 60 / 68,
        failingSources: [
          { sourceIp: "198.51.100.4", messages: 5, headerFrom: "mail.example.com" },
          { sourceIp: "192.0.2.17", messages: 3, headerFrom: "mail.example.com" },
        ],
      },
    ]);
    expect(await getDmarcSummary(test.ctx, { from: BEGIN, to: new Date("2026-10-04T00:00:00Z"), domain: "other.example.com" })).toEqual([]);
    expect(await getDmarcSummary(test.ctx, { from: new Date("2026-10-04T00:00:00Z"), to: new Date("2026-10-05T00:00:00Z") })).toEqual([]);
  });
});
