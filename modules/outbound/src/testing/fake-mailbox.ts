// A mailbox in memory for tests: it records what was sent, answers `findSentMessage` from those records, and serves
// messages a test delivers through a history that counts up. A test makes the next calls fail with `failNext`.
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import type { InboundMessage, MailboxChanges, MailboxFailure, MailboxProvider, MailboxSent } from "../contract.js";
import { REFERENCE_HEADER } from "../mime.js";

/** A message the fake mailbox sent. */
export interface FakeSentMessage {
  readonly id: string;
  readonly threadId: string;
  readonly raw: string;
  /** The `Message-ID` the message went out with: the one in `raw`, or the mailbox's own with `replaceMessageId`. */
  readonly messageId: string;
  /** The `REFERENCE_HEADER` of `raw`. */
  readonly referenceId: string;
  /** The thread the caller asked for, if any. */
  readonly requestedThreadId: string | undefined;
}

/** What a delivered test message may leave out. */
export type FakeInboundInput = Partial<Omit<InboundMessage, "threadId">> & { readonly threadId: string };

export interface FakeMailbox extends MailboxProvider {
  readonly sent: readonly FakeSentMessage[];
  /** Adds a message to the mailbox, as if it arrived now; returns its id. */
  readonly deliver: (message: FakeInboundInput) => string;
  /** Makes the next call of `operation` fail with `failure` (once per call to `failNext`). */
  readonly failNext: (operation: "send" | "findSentMessage" | "getCursor" | "listChanges" | "getMessage", failure: MailboxFailure | Err<"outbound.cursor_expired">) => void;
  /** Records a message as sent without a call, e.g. a send whose answer was lost. */
  readonly recordSent: (raw: string, threadId?: string) => MailboxSent;
}

const MESSAGE_ID = /^Message-ID: (<[^>]+>)\r?$/im;
const REFERENCE_ID = new RegExp(`^${REFERENCE_HEADER}: (<[^>]+>)\\r?$`, "im");

export interface FakeMailboxOptions {
  readonly kind?: string;
  /** Gives every sent message the mailbox's own `Message-ID`, as Gmail does. */
  readonly replaceMessageId?: boolean;
}

export function createFakeMailbox(options: FakeMailboxOptions = {}): FakeMailbox {
  const sent: FakeSentMessage[] = [];
  const inbox: { readonly position: number; readonly message: InboundMessage }[] = [];
  const failures = new Map<string, (MailboxFailure | Err<"outbound.cursor_expired">)[]>();
  let position = 100;
  let nextId = 1;

  function takeFailure(operation: string): MailboxFailure | Err<"outbound.cursor_expired"> | undefined {
    return failures.get(operation)?.shift();
  }

  function recordSent(raw: string, threadId?: string): MailboxSent {
    const id = `sent-${String(nextId++)}`;
    const thread = threadId ?? `thread-${id}`;
    const messageId = options.replaceMessageId === true ? `<${id}@mail.example.net>` : (MESSAGE_ID.exec(raw)?.[1] ?? "");
    sent.push({ id, threadId: thread, raw, messageId, referenceId: REFERENCE_ID.exec(raw)?.[1] ?? "", requestedThreadId: threadId });
    position += 1;
    return { id, threadId: thread, messageId };
  }

  return {
    kind: options.kind ?? "fake",
    sent,
    deliver(input) {
      const id = input.id ?? `in-${String(nextId++)}`;
      position += 1;
      inbox.push({
        position,
        message: {
          id,
          threadId: input.threadId,
          receivedAt: input.receivedAt ?? new Date(0),
          headers: input.headers ?? {},
          fromAddress: input.fromAddress ?? "someone@example.org",
          subject: input.subject ?? "Re:",
          text: input.text ?? "",
          contentType: input.contentType ?? "text/plain; charset=UTF-8",
        },
      });
      return id;
    },
    failNext(operation, failure) {
      failures.set(operation, [...(failures.get(operation) ?? []), failure]);
    },
    recordSent,
    send(_ctx, input): Promise<Ok<MailboxSent> | MailboxFailure> {
      const failure = takeFailure("send");
      if (failure !== undefined) return Promise.resolve(failure as MailboxFailure);
      return Promise.resolve(ok(recordSent(input.raw, input.threadId)));
    },
    findSentMessage(_ctx, lookup) {
      const failure = takeFailure("findSentMessage");
      if (failure !== undefined) return Promise.resolve(failure as MailboxFailure);
      const found = sent.find((message) => message.messageId === lookup.messageId || message.referenceId === lookup.messageId);
      return Promise.resolve(ok(found === undefined ? null : { id: found.id, threadId: found.threadId, messageId: found.messageId }));
    },
    getCursor() {
      const failure = takeFailure("getCursor");
      if (failure !== undefined) return Promise.resolve(failure as MailboxFailure);
      return Promise.resolve(ok(String(position)));
    },
    listChanges(_ctx, cursor): Promise<Ok<MailboxChanges> | MailboxFailure | Err<"outbound.cursor_expired">> {
      const failure = takeFailure("listChanges");
      if (failure !== undefined) return Promise.resolve(failure);
      const since = Number(cursor);
      if (!Number.isInteger(since)) return Promise.resolve(err("outbound.cursor_expired"));
      const messageIds = inbox.filter((entry) => entry.position > since).map((entry) => entry.message.id);
      return Promise.resolve(ok({ messageIds, cursor: String(position) }));
    },
    getMessage(_ctx, id) {
      const failure = takeFailure("getMessage");
      if (failure !== undefined) return Promise.resolve(failure as MailboxFailure);
      return Promise.resolve(ok(inbox.find((entry) => entry.message.id === id)?.message ?? null));
    },
  };
}
