"use client";

// The one-to-one part of the mailing admin page: the mailboxes with today's budget and the last reply sync, the queue
// with its status filter and Cancel for a queued message, and the latest replies. Cancel is a form posting to the
// server action through `useGuardedActionState`, with its error shown in place. Rows come prepared from the server
// (`toOutreachPanelData`); copy comes from the module's messages, styling only from @softure-ai/ui classes.
import { Button, type ClassNames, createSlotClassGetter, FormError, useGuardedActionState } from "@softure-ai/ui";
import type { ReactNode } from "react";
import type { MailingPanelFormState, ReplyKind } from "../contract.js";
import { getMailingErrorMessage, type MailingMessages } from "../messages/index.js";
import type { OutreachStatus } from "../schema.js";
import type { OutreachPanelData } from "./outreach-panel-rows.js";

export type OutreachPanelAction = (previous: MailingPanelFormState, formData: FormData) => Promise<MailingPanelFormState>;

export type OutreachPanelSlot =
  | "root"
  | "section"
  | "sectionTitle"
  | "lead"
  | "list"
  | "item"
  | "header"
  | "title"
  | "status"
  | "details"
  | "detail"
  | "warning"
  | "excerpt"
  | "actions"
  | "filter"
  | "filterLink"
  | "empty";

export interface OutreachPanelProps extends OutreachPanelData {
  /** Cancels the queued message of the form's `id` field (`cancelOutreachAction`). */
  readonly cancel: OutreachPanelAction;
  readonly messages: MailingMessages;
  readonly classNames?: ClassNames<OutreachPanelSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<OutreachPanelSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  section: "sft:flex sft:flex-col sft:gap-3",
  sectionTitle: "sft:m-0 sft:text-base sft:font-semibold sft:text-foreground",
  lead: "sft:m-0 sft:text-xs sft:text-muted",
  list: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-4 sft:p-0",
  item: "sft:flex sft:flex-col sft:gap-2",
  header: "sft:flex sft:flex-wrap sft:items-center sft:justify-between sft:gap-2",
  title: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground",
  status: "sft:text-xs sft:font-medium",
  details: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-1 sft:p-0",
  detail: "sft:m-0 sft:text-xs sft:text-muted",
  warning: "sft:m-0 sft:text-xs sft:text-warning",
  excerpt: "sft:m-0 sft:text-sm sft:text-foreground",
  actions: "sft:flex sft:flex-wrap sft:items-end sft:gap-2",
  filter: "sft:flex sft:flex-wrap sft:items-center sft:gap-2 sft:text-xs sft:text-muted",
  filterLink: "sft:text-accent sft:underline",
  empty: "sft:m-0 sft:text-sm sft:text-muted",
};

const STATUS_TONES: Readonly<Record<OutreachStatus, string>> = {
  queued: "sft:text-muted",
  claimed: "sft:text-warning",
  sent: "sft:text-success",
  rejected: "sft:text-danger",
  skipped: "sft:text-muted",
  cancelled: "sft:text-muted",
};

const KIND_TONES: Readonly<Record<ReplyKind, string>> = {
  reply: "sft:text-success",
  "auto-reply": "sft:text-muted",
  bounce: "sft:text-danger",
  "opt-out": "sft:text-warning",
};

const IDLE: MailingPanelFormState = { status: "idle" };

/** A rejected action (the network drops, a stale action after a deploy): the generic error in place. */
function getRejectedState(): MailingPanelFormState {
  return { status: "error", error: "core.unexpected" };
}

type Slot = (part: OutreachPanelSlot) => string | undefined;

function getFormError(messages: MailingMessages, state: MailingPanelFormState): string | undefined {
  if (state.error === undefined) return undefined;
  if (state.error === "auth.forbidden") return messages.admin.forbidden;
  if (state.error.startsWith("mailing.")) return getMailingErrorMessage(messages, state.error as Parameters<typeof getMailingErrorMessage>[1]);
  return messages.admin.failed;
}

function CancelForm({ action, id, messages, slot, unstyled }: { action: OutreachPanelAction; id: string; messages: MailingMessages; slot: Slot; unstyled: boolean | undefined }) {
  const [state, dispatch, isPending] = useGuardedActionState(action, IDLE, getRejectedState);
  return (
    <form action={dispatch} className={slot("actions")}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="secondary" size="sm" pending={isPending} pendingLabel={messages.admin.queue.cancelling} unstyled={unstyled}>
        {messages.admin.queue.cancel}
      </Button>
      <FormError message={getFormError(messages, state)} unstyled={unstyled} />
    </form>
  );
}

function Details({ lines, slot }: { lines: readonly string[]; slot: Slot }) {
  if (lines.length === 0) return null;
  return (
    <ul className={slot("details")}>
      {lines.map((line) => (
        <li key={line} className={slot("detail")}>
          {line}
        </li>
      ))}
    </ul>
  );
}

function Header({ title, status, tone, slot, unstyled }: { title: string; status: string | null; tone: string; slot: Slot; unstyled: boolean | undefined }) {
  return (
    <div className={slot("header")}>
      <p className={slot("title")}>{title}</p>
      {status !== null && <span className={unstyled === true ? slot("status") : `${slot("status") ?? ""} ${tone}`}>{status}</span>}
    </div>
  );
}

function Section({ title, lead, children, slot }: { title: string; lead?: string; children: ReactNode; slot: Slot }) {
  return (
    <section className={slot("section")} aria-label={title}>
      <h3 className={slot("sectionTitle")}>{title}</h3>
      {lead !== undefined && <p className={slot("lead")}>{lead}</p>}
      {children}
    </section>
  );
}

/** Mailboxes, the queue and the replies, each with an empty state. */
export function OutreachPanel({ mailboxes, filters, queue, replies, cancel, messages, classNames, unstyled }: OutreachPanelProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  const copy = messages.admin;
  return (
    <div className={slot("root")}>
      <Section title={copy.mailboxes.title} slot={slot}>
        {mailboxes.length === 0 ? (
          <p className={slot("empty")}>{copy.mailboxes.empty}</p>
        ) : (
          <ul className={slot("list")}>
            {mailboxes.map((mailbox) => (
              <li key={mailbox.mailbox} className={slot("item")} data-attention={mailbox.needsAttention ? "" : undefined}>
                <Header title={mailbox.heading} status={null} tone="" slot={slot} unstyled={unstyled} />
                <Details lines={mailbox.details} slot={slot} />
                {mailbox.gapNotice !== null && (
                  <p role="status" className={slot("warning")}>
                    {mailbox.gapNotice}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={copy.queue.title} lead={copy.queue.lead} slot={slot}>
        <nav className={slot("filter")} aria-label={copy.queue.filterLabel}>
          <span>{copy.queue.filterLabel}</span>
          {filters.map((link) => (
            <a key={link.href} href={link.href} className={slot("filterLink")} aria-current={link.isCurrent ? "page" : undefined}>
              {link.label}
            </a>
          ))}
        </nav>
        {queue.length === 0 ? (
          <p className={slot("empty")}>{copy.queue.empty}</p>
        ) : (
          <ul className={slot("list")}>
            {queue.map((message) => (
              <li key={message.id} className={slot("item")} data-status={message.status}>
                <Header title={message.heading} status={message.statusLabel} tone={STATUS_TONES[message.status]} slot={slot} unstyled={unstyled} />
                <Details lines={message.details} slot={slot} />
                {message.canCancel && <CancelForm action={cancel} id={message.id} messages={messages} slot={slot} unstyled={unstyled} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={copy.replies.title} lead={copy.replies.lead} slot={slot}>
        {replies.length === 0 ? (
          <p className={slot("empty")}>{copy.replies.empty}</p>
        ) : (
          <ul className={slot("list")}>
            {replies.map((reply) => (
              <li key={reply.id} className={slot("item")} data-kind={reply.kind}>
                <Header title={reply.heading} status={reply.kindLabel} tone={KIND_TONES[reply.kind]} slot={slot} unstyled={unstyled} />
                <p className={slot("excerpt")}>{reply.excerpt}</p>
                <Details lines={reply.details} slot={slot} />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
