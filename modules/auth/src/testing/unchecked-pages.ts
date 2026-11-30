// A test helper for an app's own suite: the `page` files under its private paths that do not run the access check
// themselves. `createAuthGuard` only sees a session cookie, and a check in a layout does not protect its pages (Next
// can render a page without its layout), so every private page calls `requireUser` (or `requireRole`) on its own.
// A text check, not a type check: comments are ignored, a helper that checks is named in `checks`, a component that
// checks inside (a module's ready page) in `checkedComponents`. It errs toward listing a page.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export interface FindUncheckedPagesOptions {
  /** The app's `app` directory (absolute, or relative to the working directory). */
  readonly appDir: string;
  /** Route prefixes whose pages must check, matched by whole segments and lowercased like the guard's. Default `["/"]`. */
  readonly protect?: readonly string[];
  /** Function names whose call counts as the check. Default `["requireUser", "requireRole"]`. */
  readonly checks?: readonly string[];
  /** Components that run the check inside (e.g. `PrivacyPage`); a page that names one counts as checked. */
  readonly checkedComponents?: readonly string[];
}

export interface UncheckedPage {
  /** The page file, relative to `appDir`, with `/` separators. */
  readonly file: string;
  /** The route it serves, route groups, parallel slots and private folders dropped. */
  readonly route: string;
}

const DEFAULT_CHECKS = ["requireUser", "requireRole"] as const;
const PAGE_FILE = /^page\.(?:tsx|ts|jsx|js)$/;

/** The pages under `protect` that neither call one of `checks` nor name one of `checkedComponents`, sorted by file. */
export function findUncheckedPages(options: FindUncheckedPagesOptions): UncheckedPage[] {
  if (!existsSync(options.appDir) || !statSync(options.appDir).isDirectory()) {
    throw new Error(`findUncheckedPages: app directory "${options.appDir}" does not exist`);
  }
  const prefixes = (options.protect ?? ["/"]).map(normalizePrefix);
  const callPatterns = (options.checks ?? DEFAULT_CHECKS).map((name) => new RegExp(`(?<![\\w$.])${escapeRegExp(name)}\\s*\\(`));
  const componentPatterns = (options.checkedComponents ?? []).map((name) => new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`));

  return listPageFiles(options.appDir, [])
    .map((segments) => ({ file: segments.join("/"), route: toRoute(segments.slice(0, -1)) }))
    .filter((page) => prefixes.some((prefix) => isUnder(page.route.toLowerCase(), prefix)))
    .filter((page) => {
      const source = stripComments(readFileSync(join(options.appDir, ...page.file.split("/")), "utf8"));
      return ![...callPatterns, ...componentPatterns].some((pattern) => pattern.test(source));
    })
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** Every page file under `dir` as its path segments from the app directory; private folders (`_x`) are skipped. */
function listPageFiles(dir: string, segments: readonly string[]): string[][] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name.startsWith("_") ? [] : listPageFiles(join(dir, entry.name), [...segments, entry.name]);
    return entry.isFile() && PAGE_FILE.test(entry.name) ? [[...segments, entry.name]] : [];
  });
}

/** The URL path of a page folder: route groups `(x)` and parallel slots `@x` are not part of it. */
function toRoute(folders: readonly string[]): string {
  const segments = folders.filter((folder) => !(folder.startsWith("(") && folder.endsWith(")")) && !folder.startsWith("@"));
  return `/${segments.join("/")}`;
}

function normalizePrefix(prefix: string): string {
  if (!prefix.startsWith("/")) throw new Error(`findUncheckedPages: protected path "${prefix}" must start with /`);
  return (prefix.length > 1 && prefix.endsWith("/") ? prefix.slice(0, -1) : prefix).toLowerCase();
}

function isUnder(route: string, prefix: string): boolean {
  return prefix === "/" || route === prefix || route.startsWith(`${prefix}/`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The source without `//` and `/* *\/` comments; string and template literals are kept as they are. */
function stripComments(source: string): string {
  let result = "";
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", index);
      index = end === -1 ? source.length : end;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? source.length : end + 2;
      result += " ";
    } else if (char === '"' || char === "'" || char === "`") {
      const end = findStringEnd(source, index);
      result += source.slice(index, end);
      index = end;
    } else {
      result += char;
      index += 1;
    }
  }
  return result;
}

/** The index after the literal that opens at `start` (its closing quote, or the end of the source). */
function findStringEnd(source: string, start: number): number {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") index += 2;
    else if (char === quote) return index + 1;
    else index += 1;
  }
  return source.length;
}
