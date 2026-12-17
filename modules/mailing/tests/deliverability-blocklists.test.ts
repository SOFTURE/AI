// DNS blocklists: listed and clean answers, a list that refuses the resolver (or whose test entry is missing) reads as
// unknown for every target, query names for IPv4, IPv6 and domains, and the TTL cache.
import { checkBlocklists, createBlocklistCache, DEFAULT_BLOCKLISTS, getQueryName, type ResolveA } from "@softure-ai/mailing/deliverability";
import { describe, expect, it, vi } from "vitest";
import { tableResolver } from "./deliverability-support.js";

const ZEN_TEST = "2.0.0.127.zen.spamhaus.org";
const DBL_TEST = "dbltest.com.dbl.spamhaus.org";
const SURBL_TEST = "test.surbl.org.multi.surbl.org";
const HEALTHY = { [ZEN_TEST]: ["127.0.0.2", "127.0.0.10"], [DBL_TEST]: ["127.0.1.2"], [SURBL_TEST]: ["127.0.0.64"] };

describe("checkBlocklists", () => {
  it("reports a listed IP and domain with the list's answers, and a clean one as not listed", async () => {
    const resolve4 = tableResolver({ ...HEALTHY, "17.2.0.192.zen.spamhaus.org": ["127.0.0.3"], "spammy.example.dbl.spamhaus.org": ["127.0.1.102"] });
    const results = await checkBlocklists({ ips: ["192.0.2.17", "192.0.2.18"], domains: ["spammy.example", "mail.example.com"], resolve4 });
    expect(results.map((result) => [result.list, result.target, result.status, result.finding, result.answers])).toEqual([
      ["spamhaus-zen", "192.0.2.17", "listed", "listed", ["127.0.0.3"]],
      ["spamhaus-zen", "192.0.2.18", "clean", "not-listed", []],
      ["spamhaus-dbl", "spammy.example", "listed", "listed", ["127.0.1.102"]],
      ["spamhaus-dbl", "mail.example.com", "clean", "not-listed", []],
      ["surbl", "spammy.example", "clean", "not-listed", []],
      ["surbl", "mail.example.com", "clean", "not-listed", []],
    ]);
  });

  it("reads a list that answers 127.255.255.254 (a public resolver) as unknown for every target, never clean", async () => {
    const resolve4 = tableResolver({ ...HEALTHY, [ZEN_TEST]: ["127.255.255.254"] });
    const results = await checkBlocklists({ ips: ["192.0.2.18"], blocklists: DEFAULT_BLOCKLISTS.slice(0, 1), resolve4 });
    expect(results).toEqual([{ list: "spamhaus-zen", target: "192.0.2.18", kind: "ip", status: "unknown", finding: "refused", answers: [] }]);
  });

  it("reads SURBL's 127.0.0.1 (a blocked resolver) as a refusal", async () => {
    const resolve4 = tableResolver({ ...HEALTHY, [SURBL_TEST]: ["127.0.0.1"], "mail.example.com.multi.surbl.org": ["127.0.0.1"] });
    const results = await checkBlocklists({ domains: ["mail.example.com"], blocklists: DEFAULT_BLOCKLISTS.slice(2), resolve4 });
    expect(results.map((result) => [result.status, result.finding])).toEqual([["unknown", "refused"]]);
  });

  it("reads a list whose test entry is not listed (a resolver that rewrites NXDOMAIN, or a dead zone) as unknown", async () => {
    const resolve4 = vi.fn<ResolveA>(tableResolver({}));
    const results = await checkBlocklists({ domains: ["mail.example.com"], blocklists: DEFAULT_BLOCKLISTS.slice(1, 2), resolve4 });
    expect(results.map((result) => [result.status, result.finding])).toEqual([["unknown", "test-entry-missing"]]);
    // The targets were never asked: an answer from an untrusted list means nothing.
    expect(resolve4.mock.calls.map(([name]) => name)).toEqual([DBL_TEST]);
  });

  it("reads an answer outside 127.0.0.0/8 (a hijacking resolver) as a refusal", async () => {
    const resolve4 = tableResolver({ ...HEALTHY, "mail.example.com.dbl.spamhaus.org": ["203.0.113.9"] });
    const results = await checkBlocklists({ domains: ["mail.example.com"], blocklists: DEFAULT_BLOCKLISTS.slice(1, 2), resolve4 });
    expect(results.map((result) => [result.status, result.finding])).toEqual([["unknown", "refused"]]);
  });

  it("reads a failed lookup (SERVFAIL, timeout) as unknown", async () => {
    const resolve4 = tableResolver({ ...HEALTHY, "mail.example.com.dbl.spamhaus.org": "ESERVFAIL" });
    const results = await checkBlocklists({ domains: ["mail.example.com"], blocklists: DEFAULT_BLOCKLISTS.slice(1, 2), resolve4 });
    expect(results.map((result) => [result.status, result.finding])).toEqual([["unknown", "lookup-failed"]]);
    const probeFailed = await checkBlocklists({ domains: ["mail.example.com"], blocklists: DEFAULT_BLOCKLISTS.slice(1, 2), resolve4: tableResolver({ [DBL_TEST]: "ETIMEOUT" }) });
    expect(probeFailed.map((result) => [result.status, result.finding])).toEqual([["unknown", "lookup-failed"]]);
  });

  it("reuses a trusted answer within the cache's TTL and asks again after it", async () => {
    let now = new Date("2026-10-03T08:00:00Z");
    const cache = createBlocklistCache({ ttlMs: 60_000, now: () => now });
    const resolve4 = vi.fn<ResolveA>(tableResolver(HEALTHY));
    const options = { ips: ["192.0.2.18"], blocklists: DEFAULT_BLOCKLISTS.slice(0, 1), resolve4, cache };
    expect((await checkBlocklists(options))[0]).toMatchObject({ status: "clean" });
    expect(resolve4).toHaveBeenCalledTimes(2);
    expect((await checkBlocklists(options))[0]).toMatchObject({ status: "clean", fromCache: true });
    expect(resolve4).toHaveBeenCalledTimes(2);
    now = new Date(now.getTime() + 60_000);
    expect((await checkBlocklists(options))[0]).toMatchObject({ status: "clean" });
    expect(resolve4).toHaveBeenCalledTimes(4);
  });

  it("never caches an unknown answer", async () => {
    const cache = createBlocklistCache();
    const resolve4 = vi.fn<ResolveA>(tableResolver({}));
    const options = { ips: ["192.0.2.18"], blocklists: DEFAULT_BLOCKLISTS.slice(0, 1), resolve4, cache };
    await checkBlocklists(options);
    await checkBlocklists(options);
    expect(resolve4).toHaveBeenCalledTimes(2);
  });
});

describe("getQueryName", () => {
  const ip = { zone: "zen.spamhaus.org", kind: "ip" } as const;

  it.each([
    ["192.0.2.17", "17.2.0.192.zen.spamhaus.org"],
    ["2001:db8::25", "5.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.zen.spamhaus.org"],
    ["mail.example.com", null],
    ["::ffff:192.0.2.1", null],
  ])("asks %s as %s", (target, name) => {
    expect(getQueryName(ip, target)).toBe(name);
  });

  it("asks a domain under the zone and refuses what is no domain", () => {
    expect(getQueryName({ zone: "dbl.spamhaus.org.", kind: "domain" }, "mail.example.com")).toBe("mail.example.com.dbl.spamhaus.org");
    expect(getQueryName({ zone: "dbl.spamhaus.org", kind: "domain" }, "192.0.2.17x..")).toBeNull();
  });
});
