// robots.txt text, asserted on literals: the same lines Next writes for the same `Robots`.
import { buildRobots, formatRobotsTxt } from "@softure-ai/seo";
import { describe, expect, it } from "vitest";
import { createSettings } from "./support.js";

describe("formatRobotsTxt", () => {
  it("writes each group's agents, allow, disallow and extra lines, a blank line, then the sitemap", () => {
    const text = formatRobotsTxt({
      rules: [
        { userAgent: "*", allow: ["/$"], disallow: ["/", "/account"], other: { "Content-Signal": "search=yes" } },
        { userAgent: ["GPTBot", "CCBot"], disallow: "/" },
      ],
      sitemap: "https://example.com/sitemap.xml",
    });

    expect(text).toBe(
      [
        "User-Agent: *",
        "Allow: /$",
        "Disallow: /",
        "Disallow: /account",
        "Content-Signal: search=yes",
        "",
        "User-Agent: GPTBot",
        "User-Agent: CCBot",
        "Disallow: /",
        "",
        "Sitemap: https://example.com/sitemap.xml",
        "",
      ].join("\n"),
    );
  });

  it("writes one line per value of a listed extra directive", () => {
    const text = formatRobotsTxt({ rules: [{ userAgent: "*", other: { "Clean-param": ["ref", "utm_source"] } }], sitemap: "https://example.com/s.xml" });

    expect(text).toBe("User-Agent: *\nClean-param: ref\nClean-param: utm_source\n\nSitemap: https://example.com/s.xml\n");
  });

  it("writes an empty disallow list as no line, like Next", () => {
    expect(formatRobotsTxt({ rules: [{ userAgent: "*", allow: ["/"], disallow: [] }], sitemap: "https://example.com/s.xml" })).toBe(
      "User-Agent: *\nAllow: /\n\nSitemap: https://example.com/s.xml\n",
    );
  });

  it("formats the module's own robots for a site", () => {
    const text = formatRobotsTxt(buildRobots(createSettings({ robots: { disallow: ["/account"] }, crawlers: { training: { enabled: false } } })));

    expect(text.startsWith("User-Agent: *\nAllow: /\nDisallow: /account\n\nUser-Agent: OAI-SearchBot\n")).toBe(true);
    expect(text).toContain("User-Agent: CCBot\nUser-Agent: Meta-ExternalAgent\nUser-Agent: Amazonbot\nDisallow: /\n\n");
    expect(text.endsWith("\nSitemap: https://app.example.com/sitemap.xml\n")).toBe(true);
  });

  it("refuses a value with a line break, which would add a directive of its own", () => {
    expect(() => formatRobotsTxt({ rules: [{ userAgent: "*", disallow: "/a\nAllow: /admin" }], sitemap: "https://example.com/s.xml" })).toThrow(
      'formatRobotsTxt: the Disallow value "/a\\nAllow: /admin" holds a line break; robots.txt values must be on one line',
    );
    expect(() => formatRobotsTxt({ rules: [{ userAgent: "*", other: { "Bad\nName": "x" } }], sitemap: "https://example.com/s.xml" })).toThrow(
      'formatRobotsTxt: the field name "Bad\\nName" holds a line break; robots.txt fields must be on one line',
    );
  });
});
