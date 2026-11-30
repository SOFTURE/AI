// The <head> of a page for a static site: canonical, Open Graph, Twitter card and JSON-LD, escaped.
import { buildSeoHeadTags, renderSeoHead, resolveStaticSeoSettings, serializeJsonLd } from "@softure-ai/seo";
import { describe, expect, it } from "vitest";

const settings = resolveStaticSeoSettings({ origin: "https://example.com", canonical: { trailingSlash: true } });

describe("buildSeoHeadTags", () => {
  it("writes the minimum for a page with a title and a path", () => {
    expect(buildSeoHeadTags({ title: "Home", path: "/" }, settings)).toEqual([
      { tag: "title", text: "Home" },
      { tag: "link", rel: "canonical", href: "https://example.com/" },
      { tag: "meta", attribute: "property", key: "og:type", content: "website" },
      { tag: "meta", attribute: "property", key: "og:url", content: "https://example.com/" },
      { tag: "meta", attribute: "property", key: "og:title", content: "Home" },
      { tag: "meta", attribute: "name", key: "twitter:card", content: "summary" },
      { tag: "meta", attribute: "name", key: "twitter:title", content: "Home" },
    ]);
  });

  it("writes every field of a full page in a fixed order", () => {
    const tags = buildSeoHeadTags(
      {
        title: "Remote work trips",
        description: "Trips for remote workers.",
        path: "/trips?ref=x#top",
        type: "article",
        siteName: "Example",
        locale: "pl_PL",
        image: { url: "/og/trips.png", alt: "A desk by the sea", width: 1200, height: 630 },
        twitter: { site: "@example", creator: "@author" },
        noindex: true,
        jsonLd: [{ "@type": "Organization", name: "Example" }, { "@type": "WebPage", name: "Trips" }],
      },
      settings,
    );

    expect(tags).toEqual([
      { tag: "title", text: "Remote work trips" },
      { tag: "meta", attribute: "name", key: "description", content: "Trips for remote workers." },
      { tag: "link", rel: "canonical", href: "https://example.com/trips/" },
      { tag: "meta", attribute: "name", key: "robots", content: "noindex" },
      { tag: "meta", attribute: "property", key: "og:type", content: "article" },
      { tag: "meta", attribute: "property", key: "og:url", content: "https://example.com/trips/" },
      { tag: "meta", attribute: "property", key: "og:title", content: "Remote work trips" },
      { tag: "meta", attribute: "property", key: "og:description", content: "Trips for remote workers." },
      { tag: "meta", attribute: "property", key: "og:site_name", content: "Example" },
      { tag: "meta", attribute: "property", key: "og:locale", content: "pl_PL" },
      { tag: "meta", attribute: "property", key: "og:image", content: "https://example.com/og/trips.png" },
      { tag: "meta", attribute: "property", key: "og:image:alt", content: "A desk by the sea" },
      { tag: "meta", attribute: "property", key: "og:image:width", content: "1200" },
      { tag: "meta", attribute: "property", key: "og:image:height", content: "630" },
      { tag: "meta", attribute: "name", key: "twitter:card", content: "summary_large_image" },
      { tag: "meta", attribute: "name", key: "twitter:site", content: "@example" },
      { tag: "meta", attribute: "name", key: "twitter:creator", content: "@author" },
      { tag: "meta", attribute: "name", key: "twitter:title", content: "Remote work trips" },
      { tag: "meta", attribute: "name", key: "twitter:description", content: "Trips for remote workers." },
      { tag: "meta", attribute: "name", key: "twitter:image", content: "https://example.com/og/trips.png" },
      { tag: "meta", attribute: "name", key: "twitter:image:alt", content: "A desk by the sea" },
      { tag: "script", type: "application/ld+json", json: '{"@type":"Organization","name":"Example"}' },
      { tag: "script", type: "application/ld+json", json: '{"@type":"WebPage","name":"Trips"}' },
    ]);
  });

  it("keeps an absolute image URL and lets the page choose a small Twitter card", () => {
    const tags = buildSeoHeadTags({ title: "A", path: "/a", image: { url: "https://cdn.example.net/a.png" }, twitter: { card: "summary" } }, settings);

    expect(tags).toContainEqual({ tag: "meta", attribute: "property", key: "og:image", content: "https://cdn.example.net/a.png" });
    expect(tags).toContainEqual({ tag: "meta", attribute: "name", key: "twitter:card", content: "summary" });
  });

  it("refuses an empty title, a path off the site and an image URL that is neither absolute nor a path", () => {
    expect(() => buildSeoHeadTags({ title: " ", path: "/" }, settings)).toThrow("buildSeoHeadTags: the title is empty");
    expect(() => buildSeoHeadTags({ title: "A", path: "https://evil.example/" }, settings)).toThrow(/is not a path on the site/);
    expect(() => buildSeoHeadTags({ title: "A", path: "/", image: { url: "javascript:alert(1)" } }, settings)).toThrow(
      'buildSeoHeadTags: the image URL "javascript:alert(1)" is neither an http(s) URL nor a path on the site',
    );
  });
});

describe("renderSeoHead", () => {
  it("renders the tags as HTML, one per line", () => {
    expect(renderSeoHead({ title: "Home", description: "Hi", path: "/", jsonLd: { "@type": "WebSite" } }, settings)).toBe(
      [
        "<title>Home</title>",
        '<meta name="description" content="Hi">',
        '<link rel="canonical" href="https://example.com/">',
        '<meta property="og:type" content="website">',
        '<meta property="og:url" content="https://example.com/">',
        '<meta property="og:title" content="Home">',
        '<meta property="og:description" content="Hi">',
        '<meta name="twitter:card" content="summary">',
        '<meta name="twitter:title" content="Home">',
        '<meta name="twitter:description" content="Hi">',
        '<script type="application/ld+json">{"@type":"WebSite"}</script>',
      ].join("\n"),
    );
  });

  it("escapes text, attributes and the JSON-LD so no value can leave its tag", () => {
    const html = renderSeoHead({ title: "<b>Tom & \"Jerry\"</b>", description: '"><script>x</script>', path: "/", jsonLd: { name: "</script><script>x</script>" } }, settings);

    expect(html).toContain("<title>&lt;b&gt;Tom &amp; &quot;Jerry&quot;&lt;/b&gt;</title>");
    expect(html).toContain('<meta name="description" content="&quot;&gt;&lt;script&gt;x&lt;/script&gt;">');
    expect(html).toContain('<script type="application/ld+json">{"name":"\\u003c/script>\\u003cscript>x\\u003c/script>"}</script>');
    expect(html.match(/<script/g)).toHaveLength(1);
  });
});

describe("serializeJsonLd", () => {
  it("escapes < so the JSON cannot close its script tag, and stays valid JSON", () => {
    const json = serializeJsonLd({ a: "</script>" });

    expect(json).toBe('{"a":"\\u003c/script>"}');
    expect(JSON.parse(json)).toEqual({ a: "</script>" });
  });

  it("refuses data JSON cannot hold", () => {
    expect(() => serializeJsonLd(undefined)).toThrow("serializeJsonLd: the data has no JSON form");
  });
});
