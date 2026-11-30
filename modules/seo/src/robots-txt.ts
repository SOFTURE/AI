// robots.txt as text, for a site that writes the file itself (a static build, a prerender script).
// The lines are the ones Next writes for the same `Robots`, so a static site and a Next app serve
// the same file for the same options.
import type { Robots, RobotsRule } from "./robots.js";

const LINE_BREAK = /[\r\n]/;

/**
 * The text of robots.txt: per group its `User-Agent` lines, then `Allow`, `Disallow` and the extra
 * lines, then an empty line; the `Sitemap` line last. Throws on a value with a line break, which
 * would add a directive of its own (the option schema refuses those; a hand-built `Robots` may not).
 */
export function formatRobotsTxt(robots: Robots): string {
  let text = "";
  for (const rule of robots.rules) {
    for (const agent of toList(rule.userAgent)) {
      text += formatLine("User-Agent", agent);
    }
    for (const path of toList(rule.allow)) {
      text += formatLine("Allow", path);
    }
    for (const path of toList(rule.disallow)) {
      text += formatLine("Disallow", path);
    }
    for (const [name, values] of Object.entries(rule.other ?? {})) {
      for (const value of toList(values)) {
        text += formatLine(name, value);
      }
    }
    text += "\n";
  }
  return text + formatLine("Sitemap", robots.sitemap);
}

function formatLine(name: string, value: string): string {
  if (LINE_BREAK.test(name)) {
    throw new Error(`formatRobotsTxt: the field name ${JSON.stringify(name)} holds a line break; robots.txt fields must be on one line`);
  }
  if (LINE_BREAK.test(value)) {
    throw new Error(`formatRobotsTxt: the ${name} value ${JSON.stringify(value)} holds a line break; robots.txt values must be on one line`);
  }
  return `${name}: ${value}\n`;
}

function toList(value: RobotsRule["allow"]): readonly string[] {
  if (value === undefined) {
    return [];
  }
  return typeof value === "string" ? [value] : value;
}
