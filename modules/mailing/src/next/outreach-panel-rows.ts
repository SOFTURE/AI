// Turns what the server read about one-to-one mail into the panel's rows, in the app's copy and time zone. Pure, so
// the page and an app with its own admin shell prepare the same rows.
import { formatMessage, type SoftureConfig } from "@softure-ai/core";
import type { MailingErrorCode, ReplyKind } from "../contract.js";
import { getMailingErrorMessage, type MailingMessages } from "../messages/index.js";
import type { OutreachStatus } from "../schema.js";
import { isOutreachStatus, OUTREACH_STATUSES, type OutreachMailboxOverview, type OutreachQueueItem, type OutreachReplyItem } from "../server/outreach-admin.js";

/** A mailbox as the panel renders it. */
export interface OutreachPanelMailbox {
  readonly mailbox: string;
  readonly heading: string;
  readonly details: readonly string[];
  /** The last sync found its point expired, or the last run failed: the panel marks the mailbox. */
  readonly needsAttention: boolean;
  /** The warning line when replies were skipped (a gap); null without one. */
  readonly gapNotice: string | null;
}

/** A message of the queue as the panel renders it. */
export interface OutreachPanelMessage {
  readonly id: string;
  readonly heading: string;
  readonly status: OutreachStatus;
  readonly statusLabel: string;
  readonly details: readonly string[];
  readonly canCancel: boolean;
}

/** A link of the queue's status filter. */
export interface OutreachPanelFilter {
  readonly label: string;
  readonly href: string;
  readonly isCurrent: boolean;
}

/** A reply as the panel renders it. */
export interface OutreachPanelReply {
  readonly id: string;
  readonly heading: string;
  readonly kind: ReplyKind;
  readonly kindLabel: string;
  readonly excerpt: string;
  readonly details: readonly string[];
}

export interface OutreachPanelData {
  readonly mailboxes: readonly OutreachPanelMailbox[];
  readonly filters: readonly OutreachPanelFilter[];
  readonly queue: readonly OutreachPanelMessage[];
  readonly replies: readonly OutreachPanelReply[];
}

export interface OutreachPanelInput {
  readonly mailboxes: readonly OutreachMailboxOverview[];
  readonly queue: readonly OutreachQueueItem[];
  readonly replies: readonly OutreachReplyItem[];
  /** The queue's current filter; null for all states. */
  readonly status: OutreachStatus | null;
}

export interface OutreachPanelFormat {
  readonly messages: MailingMessages;
  readonly config: Pick<SoftureConfig, "locale" | "timezone">;
  /** The page's path, for the filter links. */
  readonly panel: string;
}

const STATUS_PARAM = "status";

/** The panel's rows: mailboxes with their budget and sync, the filtered queue, the latest replies. */
export function toOutreachPanelData(input: OutreachPanelInput, format: OutreachPanelFormat): OutreachPanelData {
  const time = new Intl.DateTimeFormat(format.config.locale, { dateStyle: "medium", timeStyle: "short", timeZone: format.config.timezone });
  const formatTime = (value: Date): string => time.format(value);
  const copy = format.messages.admin;
  return {
    mailboxes: input.mailboxes.map((mailbox) => toMailbox(mailbox, copy, formatTime)),
    filters: [null, ...OUTREACH_STATUSES].map((status) => ({
      label: status === null ? copy.queue.all : copy.queue.status[status],
      href: status === null ? format.panel : `${format.panel}?${STATUS_PARAM}=${status}`,
      isCurrent: status === input.status,
    })),
    queue: input.queue.map((item) => toMessage(item, format.messages, formatTime)),
    replies: input.replies.map((reply) => ({
      id: reply.id,
      heading: formatMessage(copy.replies.heading, { to: reply.toAddress, scope: reply.scope }),
      kind: reply.kind,
      kindLabel: copy.replies.kind[reply.kind],
      excerpt: reply.excerpt,
      details: [formatMessage(copy.replies.received, { time: formatTime(reply.receivedAt), mailbox: reply.mailbox })],
    })),
  };
}

type AdminCopy = MailingMessages["admin"];

function toMailbox(mailbox: OutreachMailboxOverview, copy: AdminCopy, formatTime: (value: Date) => string): OutreachPanelMailbox {
  const { budget, sync } = mailbox;
  let budgetLine: string;
  if (budget === null) budgetLine = copy.mailboxes.noPacing;
  else if (budget.dayOff !== null) budgetLine = formatMessage(copy.mailboxes.dayOff, { date: budget.date, reason: copy.mailboxes.dayOffReason[budget.dayOff], queued: budget.queued });
  else budgetLine = formatMessage(copy.mailboxes.budget, { date: budget.date, sent: budget.sentToday, cap: budget.dayCap, due: budget.dueNow, queued: budget.queued });
  let syncLine: string;
  if (!mailbox.readsReplies) syncLine = copy.mailboxes.noReader;
  else if (sync === null) syncLine = copy.mailboxes.neverSynced;
  else syncLine = formatMessage(copy.mailboxes.synced, { time: formatTime(sync.syncedAt), outcome: copy.mailboxes.outcome[sync.outcome] });
  const gapNotice = sync?.gapAt == null ? null : formatMessage(copy.mailboxes.gap, { time: formatTime(sync.gapAt) });
  return {
    mailbox: mailbox.mailbox,
    heading: `${mailbox.mailbox}: ${mailbox.from}`,
    details: [budgetLine, syncLine],
    needsAttention: sync !== null && (sync.outcome === "gap" || sync.outcome === "unavailable" || sync.outcome === "refused"),
    gapNotice,
  };
}

function toMessage(item: OutreachQueueItem, messages: MailingMessages, formatTime: (value: Date) => string): OutreachPanelMessage {
  const copy = messages.admin;
  const details = [
    item.isFollowUp ? copy.queue.followUp : null,
    formatMessage(copy.queue.mailbox, { mailbox: item.mailbox }),
    item.sentAt === null ? formatMessage(copy.queue.notBefore, { time: formatTime(item.notBefore) }) : formatMessage(copy.queue.sentAt, { time: formatTime(item.sentAt) }),
    item.attempts === 0 ? null : formatMessage(copy.queue.attempts, { count: item.attempts }),
    // The column holds `mailing.*` codes (its check); one the dictionary does not know reads as unavailable.
    item.reason === null ? null : formatMessage(copy.queue.reason, { reason: getMailingErrorMessage(messages, item.reason as MailingErrorCode) }),
  ].filter((line): line is string => line !== null);
  return {
    id: item.id,
    heading: formatMessage(copy.queue.heading, { to: item.toAddress, scope: item.scope }),
    status: item.status,
    statusLabel: copy.queue.status[item.status],
    details,
    canCancel: item.status === "queued",
  };
}

/** The queue filter of the page's query: a known state, else null (all). */
export function getOutreachStatusFilter(params: Readonly<Record<string, string | readonly string[] | undefined>>): OutreachStatus | null {
  const value = params[STATUS_PARAM];
  return isOutreachStatus(value) ? value : null;
}
