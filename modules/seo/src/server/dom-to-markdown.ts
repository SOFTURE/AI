// A parsed HTML tree (domhandler) as Markdown: headings, paragraphs, emphasis, links and images, lists, code,
// quotes, rules and GitHub tables. Built for a page's content after its chrome was removed, not for arbitrary
// layouts: an element the serializer does not know is read for its content.
import { type AnyNode, type Document, type Element, isTag, isText } from "domhandler";
import { getAttributeValue, textContent } from "domutils";

type ParentNode = Document | Element;

const HEADINGS = new Map([["h1", 1], ["h2", 2], ["h3", 3], ["h4", 4], ["h5", 5], ["h6", 6]]);
/** Elements read as a run of blocks: they start and end a paragraph, their children may hold more blocks. */
const CONTAINERS = new Set([
  "address", "article", "aside", "body", "dd", "details", "div", "dl", "dt", "fieldset", "figcaption", "figure",
  "footer", "header", "hgroup", "html", "main", "p", "section", "summary",
]);
const BLOCKS = new Set([...CONTAINERS, ...HEADINGS.keys(), "blockquote", "hr", "ol", "pre", "table", "ul"]);
/** Elements whose content is never page text. */
const SKIPPED = new Set(["head", "link", "meta", "noscript", "script", "style", "template", "title"]);
const STRONG = new Set(["b", "strong"]);
const EMPHASIS = new Set(["cite", "em", "i"]);
const STRIKE = new Set(["del", "s", "strike"]);
/** Stands for a hard line break while a paragraph's whitespace is collapsed; never present in decoded text. */
const LINE_BREAK = "\u0000";
const MIN_TABLE_COLUMN = 3;

/** The Markdown of the children of `root`: blocks separated by a blank line, without a trailing newline. */
export function domToMarkdown(root: ParentNode): string {
  return renderBlocks(root.children).join("\n\n");
}

function renderBlocks(nodes: readonly AnyNode[]): string[] {
  const blocks: string[] = [];
  let paragraph = "";
  const flush = (): void => {
    const text = finishParagraph(paragraph);
    if (text !== "") blocks.push(text);
    paragraph = "";
  };
  for (const node of nodes) {
    if (isTag(node) && BLOCKS.has(node.name)) {
      flush();
      const block = renderBlock(node);
      if (block !== "") blocks.push(block);
    } else if (isTag(node) && CONTAINERS.has(node.name)) {
      flush();
    } else {
      paragraph += renderInline(node);
    }
  }
  flush();
  return blocks;
}

function renderBlock(element: Element): string {
  const level = HEADINGS.get(element.name);
  if (level !== undefined) {
    const text = finishParagraph(renderInlineChildren(element)).replaceAll("\n", " ");
    return text === "" ? "" : `${"#".repeat(level)} ${text}`;
  }
  switch (element.name) {
    case "hr":
      return "---";
    case "pre":
      return renderCodeBlock(element);
    case "blockquote":
      return prefixLines(renderBlocks(element.children).join("\n\n"), "> ", ">");
    case "ul":
    case "ol":
      return renderList(element);
    case "table":
      return renderTable(element);
    default:
      return renderBlocks(element.children).join("\n\n");
  }
}

function renderCodeBlock(pre: Element): string {
  const code = pre.children.find((child): child is Element => isTag(child) && child.name === "code");
  const language = /(?:^|\s)(?:language|lang)-(\S+)/.exec(code === undefined ? "" : (getAttributeValue(code, "class") ?? ""))?.[1] ?? "";
  const text = textContent(pre).replace(/^\n/, "").replace(/\n$/, "");
  const fence = "`".repeat(Math.max(3, longestRun(text, "`") + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}

function renderList(list: Element): string {
  const isOrdered = list.name === "ol";
  const start = Number.parseInt(getAttributeValue(list, "start") ?? "1", 10);
  const items = list.children.filter((child): child is Element => isTag(child) && child.name === "li");
  return items
    .map((item, index) => {
      const marker = isOrdered ? `${String((Number.isNaN(start) ? 1 : start) + index)}. ` : "- ";
      const body = renderBlocks(item.children).join("\n");
      return `${marker}${prefixLines(body, " ".repeat(marker.length), "").slice(marker.length)}`;
    })
    .join("\n");
}

function renderTable(table: Element): string {
  const rows = collectRows(table).map((row) =>
    row.children
      .filter((cell): cell is Element => isTag(cell) && (cell.name === "td" || cell.name === "th"))
      .map((cell) => finishParagraph(renderInlineChildren(cell)).replaceAll("\n", " ").replaceAll("|", "\\|")),
  );
  const [header, ...body] = rows.filter((row) => row.length > 0);
  if (header === undefined) return "";
  const columns = Math.max(...[header, ...body].map((row) => row.length));
  const widths = Array.from({ length: columns }, (_, column) =>
    Math.max(MIN_TABLE_COLUMN, ...[header, ...body].map((row) => (row[column] ?? "").length)),
  );
  const formatRow = (row: readonly string[]): string => `| ${widths.map((width, column) => (row[column] ?? "").padEnd(width)).join(" | ")} |`;
  return [formatRow(header), `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`, ...body.map(formatRow)].join("\n");
}

/** The table's own rows, directly or in its `thead`, `tbody` and `tfoot`; a nested table keeps its rows. */
function collectRows(table: Element): Element[] {
  return table.children.flatMap((child) => {
    if (!isTag(child)) return [];
    if (child.name === "tr") return [child];
    if (child.name === "thead" || child.name === "tbody" || child.name === "tfoot") {
      return child.children.filter((row): row is Element => isTag(row) && row.name === "tr");
    }
    return [];
  });
}

function renderInline(node: AnyNode): string {
  if (isText(node)) {
    return escapeText(node.data.replaceAll(LINE_BREAK, "")).replace(/\s+/g, " ");
  }
  if (!isTag(node) || SKIPPED.has(node.name)) {
    return "";
  }
  const name = node.name;
  if (name === "br") return LINE_BREAK;
  if (name === "img") return renderImage(node);
  if (name === "code" || name === "kbd" || name === "samp") return renderInlineCode(textContent(node));
  if (name === "a") return renderLink(node);
  if (STRONG.has(name)) return wrapInline(renderInlineChildren(node), "**");
  if (EMPHASIS.has(name)) return wrapInline(renderInlineChildren(node), "_");
  if (STRIKE.has(name)) return wrapInline(renderInlineChildren(node), "~~");
  const content = renderInlineChildren(node);
  // A block inside inline content (a `div` in a link) still separates words.
  return BLOCKS.has(name) ? ` ${content} ` : content;
}

function renderInlineChildren(element: Element): string {
  return element.children.map(renderInline).join("");
}

function renderLink(anchor: Element): string {
  const content = renderInlineChildren(anchor);
  const href = getAttributeValue(anchor, "href")?.trim();
  if (href === undefined || href === "") return content;
  const label = content.trim() === "" ? escapeText(getAttributeValue(anchor, "aria-label") ?? getAttributeValue(anchor, "title") ?? "") : content;
  const lead = /^\s/.test(label) ? " " : "";
  const trail = /\s$/.test(label) ? " " : "";
  return `${lead}[${label.trim()}](${formatDestination(href)})${trail}`;
}

function renderImage(image: Element): string {
  const src = getAttributeValue(image, "src")?.trim() ?? "";
  if (src === "") return "";
  const alt = escapeText(getAttributeValue(image, "alt") ?? "").replace(/\s+/g, " ").trim();
  return `![${alt}](${formatDestination(src)})`;
}

function renderInlineCode(text: string): string {
  const value = text.replace(/\s+/g, " ");
  if (value.trim() === "") return value;
  const fence = "`".repeat(longestRun(value, "`") + 1);
  const pad = value.startsWith("`") || value.endsWith("`") ? " " : "";
  return `${fence}${pad}${value}${pad}${fence}`;
}

/** Wraps inline Markdown in a delimiter; surrounding whitespace goes outside, so `** x**` never happens. */
function wrapInline(content: string, delimiter: string): string {
  const text = content.trim();
  if (text === "") return content === "" ? "" : " ";
  const lead = /^\s/.test(content) ? " " : "";
  const trail = /\s$/.test(content) ? " " : "";
  return `${lead}${delimiter}${text}${delimiter}${trail}`;
}

/** A link destination: spaces and parentheses would end it, so they are percent-encoded. */
function formatDestination(url: string): string {
  return url.replaceAll(" ", "%20").replaceAll("(", "%28").replaceAll(")", "%29");
}

/** Characters that would turn text into Markdown syntax are escaped. */
function escapeText(text: string): string {
  return text.replace(/[\\`*_[\]<>]/g, "\\$&");
}

/** A paragraph's collapsed lines, with a line-start marker (`#`, `-`, `+`, `1.`) in text escaped. */
function finishParagraph(paragraph: string): string {
  return paragraph
    .split(LINE_BREAK)
    .map((line) =>
      line
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^([#+-])(?=\s|$)/, "\\$1")
        .replace(/^(\d+)\.(?=\s|$)/, "$1\\."),
    )
    .filter((line) => line !== "")
    .join("  \n")
    .trim();
}

function prefixLines(text: string, prefix: string, emptyPrefix: string): string {
  return text
    .split("\n")
    .map((line) => (line === "" ? emptyPrefix : `${prefix}${line}`))
    .join("\n");
}

function longestRun(text: string, character: string): number {
  let longest = 0;
  let current = 0;
  for (const char of text) {
    current = char === character ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}
