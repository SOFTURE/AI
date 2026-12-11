// A fetched page as plain text for a model or a database: its title, its description, the text of its main
// content and the links in it, instead of raw HTML that costs thousands of tokens. Pure: the HTML is parsed into
// a static tree, so no script runs and nothing is loaded.
import { selectAll, selectOne } from "css-select";
import { type AnyNode, type Document, type Element, isTag, isText } from "domhandler";
import { getAttributeValue, removeElement, textContent } from "domutils";
import { parseDocument } from "htmlparser2";

type ParentNode = Document | Element;

export interface ReadableLink {
  /** The link's text, or its `aria-label` or `title` when it has none. */
  readonly text: string;
  /** The absolute `http:` or `https:` URL. */
  readonly url: string;
}

export interface ReadableText {
  /** `<title>`, else `og:title`, else the first `h1`; `null` when the page has none. */
  readonly title: string | null;
  /** `<meta name="description">`, else `og:description`; `null` when the page has none. */
  readonly description: string | null;
  /** The main content as paragraphs separated by a blank line, list items as `- ` lines. */
  readonly text: string;
  /** The links in the main content, in order, each URL once. */
  readonly links: readonly ReadableLink[];
}

export interface ReadableTextOptions {
  /** The page's URL (the fetch's `finalUrl`): relative links resolve against it, or against the page's `<base>`. */
  readonly baseUrl: string;
}

/** Elements that are not content: code, embedded media, navigation, controls, and anything hidden. */
const NOT_CONTENT = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "iframe",
  "object",
  "embed",
  "nav",
  "aside",
  "form",
  "button",
  "dialog",
  "select",
  "textarea",
  '[role="navigation"]',
  "[hidden]",
  '[aria-hidden="true"]',
];

/** A header or footer outside an article or a section is the page's banner or content info. */
const PAGE_LANDMARKS = "header, footer";
const SECTIONING_CONTENT = new Set(["article", "section"]);

const BLOCK_ELEMENTS = new Set([
  "address", "article", "blockquote", "body", "dd", "details", "div", "dl", "dt", "fieldset", "figcaption", "figure",
  "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "ol", "p", "pre", "section", "summary",
  "table", "tbody", "thead", "tfoot", "tr", "ul",
]);
const CELL_ELEMENTS = new Set(["td", "th"]);
/** Marks a paragraph break while the text is built; never present in decoded text. */
const BREAK = "\u0000";

/**
 * The readable text of an HTML page: `main` (else `body`) is the content, narrowed to its only `article` when it
 * has exactly one; scripts, styles, navigation, forms, asides, hidden nodes and the page's own header and footer
 * are dropped. Links keep their text in place and are listed with absolute URLs; `javascript:`, `mailto:` and
 * links to a place on the same page are left out.
 */
export function htmlToReadableText(html: string, options: ReadableTextOptions): ReadableText {
  // Script and style stay raw text (then are dropped); `pre` keeps its elements, so its `code` and links count.
  const document = parseDocument(html);
  const base = resolveBase(document, options.baseUrl);
  const title = readTitle(document);
  const description = readMeta(document, 'meta[name="description"]') ?? readMeta(document, 'meta[property="og:description"]');

  const root = selectContentRoot(document);
  for (const node of findAll(NOT_CONTENT.join(","), root)) {
    removeElement(node);
  }
  for (const node of findAll(PAGE_LANDMARKS, root)) {
    if (!isInSectioningContent(node, root)) {
      removeElement(node);
    }
  }

  return { title, description, text: buildText(root), links: collectLinks(root, base) };
}

function resolveBase(document: Document, baseUrl: string): URL | null {
  const page = parseUrl(baseUrl);
  const href = readAttribute(findOne("base[href]", document), "href");
  return (href === undefined ? null : parseUrl(href, page ?? undefined)) ?? page;
}

function readTitle(document: Document): string | null {
  const title = findOne("title", document);
  const heading = findOne("h1", document);
  const candidates = [
    title === null ? undefined : textContent(title),
    readAttribute(findOne('meta[property="og:title"]', document), "content"),
    heading === null ? undefined : textContent(heading),
  ];
  for (const candidate of candidates) {
    const value = collapseWhitespace(candidate ?? "");
    if (value !== "") return value;
  }
  return null;
}

function readMeta(document: Document, selector: string): string | null {
  const value = collapseWhitespace(readAttribute(findOne(selector, document), "content") ?? "");
  return value === "" ? null : value;
}

function readAttribute(element: Element | null, name: string): string | undefined {
  return element === null ? undefined : getAttributeValue(element, name);
}

function selectContentRoot(document: Document): ParentNode {
  const outer = findOne("main", document) ?? findOne("body", document) ?? document;
  const articles = findAll("article", outer);
  const [only] = articles;
  return articles.length === 1 && only !== undefined ? only : outer;
}

/** Whether an article or a section holds the node, up to and including `root` (the article it was narrowed to). */
function isInSectioningContent(node: Element, root: ParentNode): boolean {
  for (let parent = node.parent; parent !== null; parent = parent.parent) {
    if (isTag(parent) && SECTIONING_CONTENT.has(parent.name)) return true;
    if (parent === root) return false;
  }
  return false;
}

function buildText(root: ParentNode): string {
  const parts: string[] = [];
  appendChildren(root, parts, false);
  return parts
    .join("")
    .split(BREAK)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.replace(/^ (?=\S)/, "").trimEnd())
        .filter((line) => line.trim() !== "")
        .join("\n"),
    )
    .filter((paragraph) => paragraph !== "")
    .join("\n\n");
}

function appendNode(node: AnyNode, parts: string[], isPreformatted: boolean): void {
  if (isText(node)) {
    const clean = node.data.replaceAll(BREAK, "");
    parts.push(isPreformatted ? clean : clean.replace(/\s+/g, " "));
    return;
  }
  if (!isTag(node)) {
    return;
  }
  const tag = node.name;
  if (tag === "br") {
    parts.push("\n");
    return;
  }
  if (tag === "li") {
    const list = node.parent;
    const marker = list !== null && isTag(list) && list.name === "ol" ? `${String(listPosition(node, list))}. ` : "- ";
    parts.push(`\n${marker}`);
    appendChildren(node, parts, isPreformatted);
    parts.push("\n");
    return;
  }
  if (CELL_ELEMENTS.has(tag)) {
    // A space before every cell; the one before a row's first cell goes with the line's leading space.
    parts.push(" ");
    appendChildren(node, parts, isPreformatted);
    return;
  }
  const isBlock = BLOCK_ELEMENTS.has(tag);
  if (isBlock) parts.push(tag === "tr" ? "\n" : BREAK);
  appendChildren(node, parts, isPreformatted || tag === "pre");
  if (isBlock) parts.push(tag === "tr" ? "\n" : BREAK);
}

function appendChildren(node: ParentNode, parts: string[], isPreformatted: boolean): void {
  for (const child of node.children) {
    appendNode(child, parts, isPreformatted);
  }
}

function listPosition(item: Element, list: Element): number {
  const siblings = list.children.filter((child): child is Element => isTag(child) && child.name === "li");
  const start = Number.parseInt(getAttributeValue(list, "start") ?? "1", 10);
  return (Number.isNaN(start) ? 1 : start) + siblings.indexOf(item);
}

function collectLinks(root: ParentNode, base: URL | null): ReadableLink[] {
  const links: ReadableLink[] = [];
  const seen = new Set<string>();
  for (const anchor of findAll("a[href]", root)) {
    const target = parseUrl(getAttributeValue(anchor, "href")?.trim() ?? "", base ?? undefined);
    if (target === null || (target.protocol !== "http:" && target.protocol !== "https:")) continue;
    if (base !== null && target.hash !== "" && withoutHash(target) === withoutHash(base)) continue;
    const url = target.toString();
    if (seen.has(url)) continue;
    const label = getAttributeValue(anchor, "aria-label") ?? getAttributeValue(anchor, "title") ?? "";
    const text = collapseWhitespace(textContent(anchor)) || collapseWhitespace(label);
    seen.add(url);
    links.push({ text, url });
  }
  return links;
}

/** Every element under `root` that matches `selector`, in document order. */
function findAll(selector: string, root: AnyNode): Element[] {
  return selectAll<AnyNode, Element>(selector, root);
}

/** The first element under `root` that matches `selector`. */
function findOne(selector: string, root: AnyNode): Element | null {
  return selectOne<AnyNode, Element>(selector, root);
}

/** `URL.parse` without it: the package supports Node 22.0, where `URL.parse` is missing. */
function parseUrl(value: string, base?: URL): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

function withoutHash(url: URL): string {
  return url.href.slice(0, url.href.length - url.hash.length);
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
