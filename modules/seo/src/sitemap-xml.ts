// sitemap.xml as text, for a site that writes the file itself (a static build, a prerender script).
// The XML is the one Next writes for the same entries, with every value escaped for XML.
import type { SitemapUrl } from "./sitemap.js";

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

const XML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

/**
 * The text of sitemap.xml for `buildSitemap`'s URLs: one `<url>` each with `<loc>` and, when the
 * entry has them, `<lastmod>` (ISO 8601), `<changefreq>` and `<priority>`. Throws on an invalid date.
 */
export function formatSitemapXml(urls: readonly SitemapUrl[]): string {
  let xml = XML_HEAD;
  for (const entry of urls) {
    xml += `<url>\n<loc>${escapeXml(entry.url)}</loc>\n`;
    if (entry.lastModified !== undefined) {
      xml += `<lastmod>${formatDate(entry)}</lastmod>\n`;
    }
    if (entry.changeFrequency !== undefined) {
      xml += `<changefreq>${escapeXml(entry.changeFrequency)}</changefreq>\n`;
    }
    if (entry.priority !== undefined) {
      xml += `<priority>${escapeXml(String(entry.priority))}</priority>\n`;
    }
    xml += "</url>\n";
  }
  return `${xml}</urlset>\n`;
}

function formatDate(entry: SitemapUrl): string {
  const time = entry.lastModified?.getTime() ?? Number.NaN;
  if (Number.isNaN(time)) {
    throw new Error(`formatSitemapXml: the lastModified of "${entry.url}" is not a valid date`);
  }
  return new Date(time).toISOString();
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}
