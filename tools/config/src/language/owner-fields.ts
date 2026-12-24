// Owner fields: the parts of an owner entry addressed to the owner, written in `chatLanguage` by the rule
// `@softure-ai/skills` installs (WORKFLOW §12.1.1), so the language gate leaves them alone (issue #1590).
//
// Markdown: under `## Owner decisions and checks`, `## Before the next release` and a change's `## Roadmap handoff`,
// an item head (a checkbox, or a `- **Owner step:**` / `- **Owner check:**` line) is the entry's title and carries
// indented `- <key>:` sub-items; a field goes on in the lines indented deeper than its bullet. The rules follow `context_state.py`
// (`list_blocks`), which reads the same entries into `context/state.json`.
// JSON: the copies of those fields in `context/state.json` (`owner_queue[]`, `owner_queue_pending[]`) and the package-update entries of
// `context/workflow.json` (`routines.packageUpdates.hold[]`, `ownerSteps[]`).
// Alert texts: `ops/grafana/rules.json`, the one place `@softure-ai/observability` reads an app's alert rules from, holds
// the folder title, rule titles and annotations Grafana puts into the alert mail the owner reads (issue #1595).

const OWNER_SECTIONS = new Set(["owner decisions and checks", "before the next release", "roadmap handoff"]);
const OWNER_FIELD_KEYS = ["title", "kind", "why", "what", "steps", "done", "yes", "no", "later", "refs", "origin"];

const HEADING = /^#{1,6}\s(?<title>.*)$/;
const ITEM_HEAD = /^\s*-\s+(?:\[[ xX]\]\s|\*\*Owner (?:step|check):\*\*)/;
const OWNER_FIELD = new RegExp(`^(?<indent>\\s+)[-*+]\\s+(?:${OWNER_FIELD_KEYS.join("|")}):`, "i");

/** Indentation width of a line, a tab counting as up to the next multiple of eight (Python's `expandtabs`). */
function getIndentWidth(line: string): number {
  let width = 0;
  for (const character of line) {
    if (character === " ") width += 1;
    else if (character === "\t") width += 8 - (width % 8);
    else break;
  }
  return width;
}

/** A heading's text without its closing `#`s, trimmed and lower-cased; a plain loop, so it is linear in the line. */
function readHeadingTitle(raw: string): string {
  let end = raw.length;
  while (end > 0 && /\s|#/.test(raw.charAt(end - 1))) end -= 1;
  return raw.slice(0, end).trim().toLowerCase();
}

interface OwnerItemState {
  isInSection: boolean;
  isInItem: boolean;
  /** Indent of the open field's bullet; `null` while no field is open. */
  fieldIndent: number | null;
}

/** Whether `line` belongs to an owner field, updating `state` for the next line. */
function readOwnerFieldLine(line: string, state: OwnerItemState): boolean {
  const heading = HEADING.exec(line);
  if (heading) {
    const isSectionHeading = line.startsWith("## ") || line.startsWith("# ");
    if (isSectionHeading) state.isInSection = OWNER_SECTIONS.has(readHeadingTitle(heading.groups?.title ?? ""));
    state.isInItem = false;
    state.fieldIndent = null;
    return false;
  }
  if (!state.isInSection) return false;
  if (ITEM_HEAD.test(line)) {
    // The head line is the entry's title (§12.1.1), a ticked one with its `— done/declined/later: …` tail (#1653).
    state.isInItem = true;
    state.fieldIndent = null;
    return true;
  }
  if (!state.isInItem) return false;
  const field = OWNER_FIELD.exec(line);
  if (field) {
    state.fieldIndent = getIndentWidth(field.groups?.indent ?? "");
    return true;
  }
  if (state.fieldIndent !== null && line.trim() !== "" && getIndentWidth(line) > state.fieldIndent) return true;
  // A continuation of the item's own text keeps the item open only before its first field (`list_blocks`).
  const isHeadContinuation =
    state.fieldIndent === null && /^\s/.test(line) && line.trim() !== "" && !/^\s*(?:[-*+]|\d+[.)])\s/.test(line);
  if (!isHeadContinuation) state.isInItem = false;
  state.fieldIndent = null;
  return false;
}

/** 0-based numbers of the Markdown lines that hold owner fields. */
export function findOwnerFieldLines(text: string): Set<number> {
  const state: OwnerItemState = { isInSection: false, isInItem: false, fieldIndent: null };
  const lines = new Set<number>();
  text.split("\n").forEach((line, index) => {
    if (readOwnerFieldLine(line, state)) lines.add(index);
  });
  return lines;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Every string inside `value` (nested arrays and objects included). */
function collectStrings(value: unknown, into: Set<string>): void {
  if (typeof value === "string") into.add(value);
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, into);
  else if (isRecord(value)) for (const item of Object.values(value)) collectStrings(item, into);
}

// The rules file of `@softure-ai/observability` (`GRAFANA_RULES_PATH` there); config does not depend on it.
const GRAFANA_RULES_PATH = "ops/grafana/rules.json";

// `text` is the checkbox line copied by `context_state.py`: the entry's title in chatLanguage (#1653).
const JSON_OWNER_FIELDS = ["text", "title", "why", "what", "steps", "answers", "refs", "origin"];

function collectOwnerFields(entries: unknown, into: Set<string>): void {
  if (!Array.isArray(entries)) return;
  for (const entry of entries) {
    if (!isRecord(entry)) continue;
    for (const key of JSON_OWNER_FIELDS) {
      const value = entry[key];
      if (key === "refs" && Array.isArray(value)) {
        // A ref's path is a path, not owner prose: only its label is skipped.
        for (const ref of value) if (isRecord(ref) && typeof ref.label === "string") into.add(ref.label);
      } else {
        collectStrings(value, into);
      }
    }
  }
}

// `context_state.py` writes its owner queues as top-level `owner_queue*` arrays of the same entry shape: `owner_queue`,
// `owner_queue_pending` (entries waiting for a release, issue #2027) and any later one.
const OWNER_QUEUE_PREFIX = "owner_queue";

function collectOwnerQueues(state: Record<string, unknown>, into: Set<string>): void {
  for (const [key, entries] of Object.entries(state)) {
    if (key.startsWith(OWNER_QUEUE_PREFIX)) collectOwnerFields(entries, into);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Not valid JSON: the file is checked in full.
    return undefined;
  }
}

/** The alert texts of a Grafana rules file: `folder.title`, every rule's `title` and the values of its `annotations`. */
function collectAlertTexts(data: Record<string, unknown>, into: Set<string>): void {
  if (isRecord(data.folder) && typeof data.folder.title === "string") into.add(data.folder.title);
  if (!Array.isArray(data.rules)) return;
  for (const rule of data.rules) {
    if (!isRecord(rule)) continue;
    if (typeof rule.title === "string") into.add(rule.title);
    collectStrings(rule.annotations, into);
  }
}

/** Whether a normalized repo-relative path is `<file>` at the root or inside any folder. */
function isAtPath(normalized: string, file: string): boolean {
  return normalized === file || normalized.endsWith(`/${file}`);
}

/**
 * The owner-field values of `context/state.json` or `context/workflow.json`, and the alert texts of
 * `ops/grafana/rules.json`; `null` for any other file and for a file that does not parse, which is then checked in
 * full.
 */
export function readOwnerFieldValues(path: string, text: string): ReadonlySet<string> | null {
  const normalized = path.replaceAll("\\", "/");
  const isState = isAtPath(normalized, "context/state.json");
  const isWorkflow = isAtPath(normalized, "context/workflow.json");
  const isAlertRules = isAtPath(normalized, GRAFANA_RULES_PATH);
  if (!isState && !isWorkflow && !isAlertRules) return null;
  const data = parseJson(text);
  if (!isRecord(data)) return null;
  const values = new Set<string>();
  if (isAlertRules) collectAlertTexts(data, values);
  if (isState) collectOwnerQueues(data, values);
  const routines = isWorkflow && isRecord(data.routines) ? data.routines.packageUpdates : undefined;
  if (isRecord(routines)) {
    collectOwnerFields(routines.hold, values);
    collectOwnerFields(routines.ownerSteps, values);
  }
  return values;
}

/** The end (exclusive) of the JSON string literal opening at `start`; `null` when the line ends first. */
function findStringEnd(line: string, start: number): number | null {
  for (let index = start + 1; index < line.length; index += 1) {
    const character = line.charAt(index);
    if (character === "\\") index += 1;
    else if (character === '"') return index + 1;
  }
  return null;
}

/**
 * `line` with every JSON string literal whose value is one of `values` emptied. One pass over the line, so a line full
 * of quotes and backslashes costs linear time (a regex rescanning from every quote is polynomial).
 */
export function blankOwnerFieldValues(line: string, values: ReadonlySet<string>): string {
  if (values.size === 0) return line;
  let result = "";
  let from = 0;
  let index = line.indexOf('"');
  while (index !== -1) {
    const end = findStringEnd(line, index);
    if (end === null) break;
    const value = parseJson(line.slice(index, end));
    if (typeof value === "string" && values.has(value)) {
      result += `${line.slice(from, index)}""`;
      from = end;
    }
    index = line.indexOf('"', end);
  }
  return result + line.slice(from);
}
