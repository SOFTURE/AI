// sitemap.xml text, asserted on literals: the same XML Next writes for the same entries, escaped.
import { buildSitemap, formatSitemapXml, resolveStaticSeoSettings, type SitemapUrl } from "@softure-ai/seo";
import { describe, expect, it } from "vitest";

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

describe("formatSitemapXml", () => {
  it("writes an empty urlset for no entries", () => {
    expect(formatSitemapXml([])).toBe(`${HEAD}</urlset>\n`);
  });

  it("writes each URL with only the fields it has, in Next's order", () => {
    const xml = formatSitemapXml([
      { url: "https://example.com/" },
      { url: "https://example.com/pricing", lastModified: new Date("2026-11-02T10:00:00.000Z"), changeFrequency: "monthly", priority: 0 },
    ]);

    expect(xml).toBe(
      `${HEAD}<url>\n<loc>https://example.com/</loc>\n</url>\n` +
        "<url>\n<loc>https://example.com/pricing</loc>\n<lastmod>2026-11-02T10:00:00.000Z</lastmod>\n<changefreq>monthly</changefreq>\n<priority>0</priority>\n</url>\n" +
        "</urlset>\n",
    );
  });

  it("escapes the XML special characters in a URL", () => {
    expect(formatSitemapXml([{ url: "https://example.com/a?b=1&c=<2>'\"" }])).toContain(
      "<loc>https://example.com/a?b=1&amp;c=&lt;2&gt;&apos;&quot;</loc>",
    );
  });

  it("escapes the XML special characters in changefreq and priority", () => {
    const entry = { url: "https://example.com/", changeFrequency: "daily</changefreq><x>", priority: "1<y>" } as unknown as SitemapUrl;
    const xml = formatSitemapXml([entry]);
    expect(xml).toContain("<changefreq>daily&lt;/changefreq&gt;&lt;x&gt;</changefreq>");
    expect(xml).toContain("<priority>1&lt;y&gt;</priority>");
  });

  it("refuses an invalid date instead of writing a broken lastmod", () => {
    expect(() => formatSitemapXml([{ url: "https://example.com/", lastModified: new Date("nope") }])).toThrow(
      'formatSitemapXml: the lastModified of "https://example.com/" is not a valid date',
    );
  });

  it("formats the module's own sitemap for a static site", async () => {
    const settings = resolveStaticSeoSettings({ origin: "https://www.example.com", canonical: { host: "apex" }, sitemap: { entries: [{ path: "/" }, { path: "/about/" }] } });

    expect(formatSitemapXml(await buildSitemap(settings))).toBe(
      `${HEAD}<url>\n<loc>https://example.com/</loc>\n</url>\n<url>\n<loc>https://example.com/about</loc>\n</url>\n</urlset>\n`,
    );
  });
});
