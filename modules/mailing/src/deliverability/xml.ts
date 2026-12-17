// A small XML reader for machine-written reports (DMARC aggregate reports): elements, text, CDATA and the predefined
// and numeric entities. It refuses a DOCTYPE, so no entity can expand and no external resource is named. Attributes
// are skipped and a namespace prefix is dropped from element names. One pass with `indexOf`: linear on any input.

export interface XmlElement {
  /** The local name (`feedback` for `<ns:feedback>`). */
  readonly name: string;
  readonly children: XmlElement[];
  /** The element's own text, entities decoded, trimmed. */
  text: string;
}

export type XmlErrorCode = "doctype" | "malformed" | "too-deep";

export type XmlResult = { readonly ok: true; readonly root: XmlElement } | { readonly ok: false; readonly error: XmlErrorCode };

const MAX_DEPTH = 64;

const PREDEFINED_ENTITIES: Readonly<Record<string, string>> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** Parses `source` into its root element. Never throws. */
export function parseXml(source: string): XmlResult {
  const stack: XmlElement[] = [];
  const texts: string[][] = [];
  let root: XmlElement | null = null;
  let index = 0;
  while (index < source.length) {
    const open = source.indexOf("<", index);
    const textEnd = open === -1 ? source.length : open;
    if (textEnd > index) {
      const text = source.slice(index, textEnd);
      const top = texts[texts.length - 1];
      if (top === undefined) {
        if (text.trim() !== "") return { ok: false, error: "malformed" };
      } else {
        const decoded = decodeEntities(text);
        if (decoded === null) return { ok: false, error: "malformed" };
        top.push(decoded);
      }
    }
    if (open === -1) break;
    if (source.startsWith("<?", open)) {
      const end = source.indexOf("?>", open + 2);
      if (end === -1) return { ok: false, error: "malformed" };
      index = end + 2;
    } else if (source.startsWith("<!--", open)) {
      const end = source.indexOf("-->", open + 4);
      if (end === -1) return { ok: false, error: "malformed" };
      index = end + 3;
    } else if (source.startsWith("<![CDATA[", open)) {
      const end = source.indexOf("]]>", open + 9);
      const top = texts[texts.length - 1];
      if (end === -1 || top === undefined) return { ok: false, error: "malformed" };
      top.push(source.slice(open + 9, end));
      index = end + 3;
    } else if (source.startsWith("<!", open)) {
      // A DOCTYPE (or any other declaration): refused, so nothing can declare an entity.
      return { ok: false, error: "doctype" };
    } else if (source.startsWith("</", open)) {
      const end = source.indexOf(">", open + 2);
      if (end === -1) return { ok: false, error: "malformed" };
      const name = getLocalName(source.slice(open + 2, end).trim());
      const element = stack.pop();
      const text = texts.pop();
      if (element === undefined || text === undefined || element.name !== name) return { ok: false, error: "malformed" };
      element.text = text.join("").trim();
      index = end + 1;
    } else {
      const end = source.indexOf(">", open + 1);
      if (end === -1) return { ok: false, error: "malformed" };
      const selfClosing = source[end - 1] === "/";
      const tag = source.slice(open + 1, selfClosing ? end - 1 : end);
      const name = getLocalName(readTagName(tag));
      if (name === "") return { ok: false, error: "malformed" };
      const element: XmlElement = { name, children: [], text: "" };
      const parent = stack[stack.length - 1];
      if (parent === undefined) {
        if (root !== null) return { ok: false, error: "malformed" };
        root = element;
      } else {
        parent.children.push(element);
      }
      if (!selfClosing) {
        if (stack.length >= MAX_DEPTH) return { ok: false, error: "too-deep" };
        stack.push(element);
        texts.push([]);
      }
      index = end + 1;
    }
  }
  if (root === null || stack.length > 0) return { ok: false, error: "malformed" };
  return { ok: true, root };
}

/** The first child named `name`, or undefined. */
export function getChild(element: XmlElement | undefined, name: string): XmlElement | undefined {
  return element?.children.find((child) => child.name === name);
}

/** Every child named `name`. */
export function getChildren(element: XmlElement | undefined, name: string): XmlElement[] {
  return element?.children.filter((child) => child.name === name) ?? [];
}

/** The text of the element at `path` under `element`, or undefined when a step is missing. */
export function getText(element: XmlElement | undefined, ...path: string[]): string | undefined {
  let current = element;
  for (const name of path) current = getChild(current, name);
  return current?.text;
}

function readTagName(tag: string): string {
  let end = 0;
  while (end < tag.length && !isSpace(tag.charCodeAt(end))) end += 1;
  return tag.slice(0, end);
}

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function getLocalName(name: string): string {
  return name.slice(name.indexOf(":") + 1);
}

/** Decodes the predefined and numeric entities; null for an unknown or unterminated one. */
function decodeEntities(text: string): string | null {
  if (!text.includes("&")) return text;
  const parts: string[] = [];
  let index = 0;
  while (index < text.length) {
    const amp = text.indexOf("&", index);
    if (amp === -1) {
      parts.push(text.slice(index));
      break;
    }
    parts.push(text.slice(index, amp));
    const semicolon = text.indexOf(";", amp + 1);
    if (semicolon === -1 || semicolon - amp > 12) return null;
    const entity = text.slice(amp + 1, semicolon);
    const decoded = decodeEntity(entity);
    if (decoded === null) return null;
    parts.push(decoded);
    index = semicolon + 1;
  }
  return parts.join("");
}

function decodeEntity(entity: string): string | null {
  if (Object.hasOwn(PREDEFINED_ENTITIES, entity)) return PREDEFINED_ENTITIES[entity] ?? null;
  const hex = /^#x([0-9a-f]{1,6})$/i.exec(entity)?.[1];
  const decimal = /^#([0-9]{1,7})$/.exec(entity)?.[1];
  const code = hex === undefined ? (decimal === undefined ? Number.NaN : Number.parseInt(decimal, 10)) : Number.parseInt(hex, 16);
  if (!Number.isInteger(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
  return String.fromCodePoint(code);
}
