// Settings for a site without softure.config.ts: the module's option schema and routes.
import { resolveStaticSeoSettings } from "@softure-ai/seo";
import { describe, expect, it } from "vitest";

describe("resolveStaticSeoSettings", () => {
  it("resolves the defaults on the given origin with the module's routes", () => {
    expect(resolveStaticSeoSettings({ origin: "https://example.com" })).toEqual({
      siteOrigin: "https://example.com",
      trailingSlash: false,
      robots: { allow: ["/"], disallow: [], other: {} },
      crawlers: {
        search: { enabled: true, extra: [] },
        onDemand: { enabled: true, extra: [] },
        training: { enabled: true, extra: [] },
      },
      sitemap: { entries: [], contributors: [] },
      indexNowKey: null,
      routes: { sitemap: "/sitemap.xml", indexNowKey: "/indexnow-key.txt" },
    });
  });

  it("applies the canonical host and trailing slash rules", () => {
    const settings = resolveStaticSeoSettings({ origin: "https://example.com", canonical: { host: "www", trailingSlash: true } });

    expect(settings.siteOrigin).toBe("https://www.example.com");
    expect(settings.trailingSlash).toBe(true);
  });

  it("refuses invalid options with every problem named", () => {
    expect(() => resolveStaticSeoSettings({ origin: "https://example.com/path", robots: { disallow: ["account"] } })).toThrow(
      /@softure-ai\/seo: invalid static site options[\s\S]*origin[\s\S]*robots\.disallow\[0\]/,
    );
  });
});
