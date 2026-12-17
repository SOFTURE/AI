// From drafts to what the inbox and the draft view render: counters, rows and the view model in the app's copy,
// times in the app's time zone. The pages use them, and an app that builds its own page shell uses the same mapping.
import { formatMessage, type SoftureConfig } from "@softure-ai/core";
import type { Draft, DraftCounts, DraftRecord } from "../contract.js";
import { getKindLabel, type DraftsMessages } from "../messages/index.js";
import type { DraftsInboxCounter, DraftsInboxRow } from "../ui/drafts-inbox.js";
import type { DraftViewModel } from "../ui/draft-view.js";

const EXCERPT_LENGTH = 160;
const CONTEXT_VALUE_LENGTH = 500;

export interface DraftsViewOptions {
  readonly messages: DraftsMessages;
  readonly config: SoftureConfig;
  /** The inbox route, e.g. `/drafts`; a draft lives under it at `/drafts/<id>`. */
  readonly inbox: string;
}

/** "All" and one counter per kind with pending drafts, each linking to the inbox filtered to it. */
export function toDraftsInboxCounters(counts: DraftCounts, currentKind: string | null, { messages, inbox }: Omit<DraftsViewOptions, "config">): DraftsInboxCounter[] {
  const all = { key: "", label: formatMessage(messages.inbox.count, { label: messages.inbox.all, count: counts.total }), href: inbox, isCurrent: currentKind === null };
  const kinds = Object.entries(counts.byKind).map(([kind, count]) => ({
    key: kind,
    label: formatMessage(messages.inbox.count, { label: getKindLabel(messages, kind), count }),
    href: `${inbox}?kind=${encodeURIComponent(kind)}`,
    isCurrent: currentKind === kind,
  }));
  return [all, ...kinds];
}

export function toDraftsInboxRows(drafts: readonly Draft[], { messages, config, inbox }: DraftsViewOptions): DraftsInboxRow[] {
  const format = createFormat(config);
  return drafts.map((draft) => ({
    id: draft.id,
    href: getDraftHref(inbox, draft.id),
    kindLabel: getKindLabel(messages, draft.kind),
    title: draft.title ?? messages.inbox.untitled,
    excerpt: cut(draft.body.replace(/\s+/g, " "), EXCERPT_LENGTH),
    meta: formatMessage(messages.inbox.created, { at: format.format(draft.createdAt) }),
  }));
}

export function toDraftView(draft: DraftRecord, { messages, config, inbox }: DraftsViewOptions): DraftViewModel {
  const format = createFormat(config);
  return {
    id: draft.id,
    version: draft.version,
    heading: `${getKindLabel(messages, draft.kind)}: ${draft.title ?? messages.inbox.untitled}`,
    statusLabel: messages.status[draft.status],
    isPending: draft.status === "pending",
    title: draft.title,
    body: draft.body,
    context: Object.entries(draft.context).map(([label, value]) => ({ label, value: cut(typeof value === "string" ? value : JSON.stringify(value) ?? "", CONTEXT_VALUE_LENGTH) })),
    notes: getNotes(draft, messages, format),
    versions: draft.versions.map((version) => ({
      version: version.version,
      line: [
        formatMessage(messages.draft.versionLine, { version: version.version, source: messages.source[version.source], at: format.format(version.createdAt) }),
        ...(version.actorId === null ? [] : [formatMessage(messages.draft.byActor, { actor: version.actorId })]),
      ].join(", "),
      feedback: version.feedback === null ? null : formatMessage(messages.draft.feedback, { feedback: version.feedback }),
      title: version.title,
      body: version.body,
    })),
    newerHref: draft.supersededBy === null ? null : getDraftHref(inbox, draft.supersededBy),
    inboxHref: inbox,
    timeZone: config.timezone,
  };
}

/** The draft's page under the inbox route. */
export function getDraftHref(inbox: string, id: string): string {
  return `${inbox.replace(/\/$/, "")}/${encodeURIComponent(id)}`;
}

function getNotes(draft: DraftRecord, messages: DraftsMessages, format: Intl.DateTimeFormat): string[] {
  const notes: string[] = [];
  if (draft.status === "superseded") notes.push(messages.draft.superseded);
  if (draft.decidedBy !== null && draft.decidedAt !== null) {
    notes.push(formatMessage(messages.draft.decided, { status: messages.status[draft.status === "rejected" ? "rejected" : "approved"], actor: draft.decidedBy, at: format.format(draft.decidedAt) }));
  }
  if (draft.status === "approved" && draft.sendAt !== null) notes.push(formatMessage(messages.draft.scheduled, { at: format.format(draft.sendAt) }));
  if (draft.sentAt !== null) notes.push(formatMessage(messages.draft.sent, { at: format.format(draft.sentAt) }));
  if (draft.errorCode !== null) notes.push(formatMessage(messages.draft.failed, { code: draft.errorCode }));
  if (draft.remindAt !== null) notes.push(formatMessage(messages.draft.reminder, { at: format.format(draft.remindAt) }));
  return notes;
}

function createFormat(config: SoftureConfig): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(config.locale, { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone });
}

function cut(text: string, length: number): string {
  const characters = Array.from(text);
  return characters.length <= length ? text : `${characters.slice(0, length - 1).join("")}…`;
}
