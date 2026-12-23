// A mailbox reader for tests: messages a test delivers into an in-memory inbox, read like a mailbox with a history
// (each delivered message moves the history point by one), also listed by the time it was received. A test can expire
// the point or make a read fail.
import type { ChangesOutcome, CursorOutcome, InboundMessage, MailboxReader, MessageOutcome, ReadFailure, ReceivedSinceOutcome } from "../contract.js";

export interface FakeMailboxReaderOptions {
  /** How many message ids one `listChanges` returns at most; the rest come with `hasMore`. Default: all. */
  readonly pageSize?: number;
  /** Whether it lists messages by the time they were received (`listReceivedSince`), as gmailReader does. Default true. */
  readonly listsReceived?: boolean;
}

export interface FakeMailboxReader extends MailboxReader {
  /** Adds a message to the inbox; the fields not given get test defaults (a reply from `bob@example.org`). */
  deliver(message: Partial<InboundMessage> & Pick<InboundMessage, "threadId">): InboundMessage;
  /** Removes a delivered message, as a mailbox does when it is deleted: `getMessage` answers `gone`. */
  remove(id: string): void;
  /** Makes every history point older than now expire, as a mailbox that keeps a week of history. */
  expireCursors(): void;
  /** The next read of each kind answers this failure; `null` clears it. */
  failNextRead(failure: ReadFailure | null): void;
  /** How many reads were made, of every kind. */
  readonly reads: number;
}

export function fakeMailboxReader(options: FakeMailboxReaderOptions = {}): FakeMailboxReader {
  const log: InboundMessage[] = [];
  const removed = new Set<string>();
  let oldestValid = 0;
  let failure: ReadFailure | null = null;
  let reads = 0;

  function takeFailure(): ReadFailure | null {
    reads += 1;
    const next = failure;
    failure = null;
    return next;
  }

  /** The messages received since `since`, oldest first; cut to the newest `pageSize` like a provider listing newest first. */
  function listReceivedSince(since: Date): Promise<ReceivedSinceOutcome> {
    const failed = takeFailure();
    if (failed !== null) return Promise.resolve(failed);
    const received = log.filter((message) => message.receivedAt.getTime() >= since.getTime() && !removed.has(message.id));
    received.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
    const kept = options.pageSize === undefined ? received : received.slice(-options.pageSize);
    return Promise.resolve({ status: "ok", messageIds: kept.map((message) => message.id), hasMore: kept.length < received.length });
  }

  return {
    name: "fake",
    get reads() {
      return reads;
    },
    deliver(message) {
      const delivered: InboundMessage = {
        id: `in-${String(log.length + 1)}`,
        receivedAt: new Date(),
        headers: {},
        fromAddress: "bob@example.org",
        subject: "Re: Hello",
        text: "Sounds good.",
        contentType: "text/plain; charset=UTF-8",
        ...message,
      };
      log.push(delivered);
      return delivered;
    },
    remove(id) {
      removed.add(id);
    },
    expireCursors() {
      oldestValid = log.length;
    },
    failNextRead(next) {
      failure = next;
    },
    getCursor(): Promise<CursorOutcome> {
      const failed = takeFailure();
      return Promise.resolve(failed ?? { status: "ok", cursor: String(log.length) });
    },
    listChanges(cursor): Promise<ChangesOutcome> {
      const failed = takeFailure();
      if (failed !== null) return Promise.resolve(failed);
      const start = Number(cursor);
      if (!Number.isInteger(start) || start < oldestValid || start > log.length) return Promise.resolve({ status: "cursor_expired" });
      const end = options.pageSize === undefined ? log.length : Math.min(log.length, start + options.pageSize);
      const messageIds = log.slice(start, end).map((message) => message.id);
      return Promise.resolve({ status: "ok", messageIds, cursor: String(end), hasMore: end < log.length });
    },
    ...(options.listsReceived === false ? {} : { listReceivedSince }),
    getMessage(id): Promise<MessageOutcome> {
      const failed = takeFailure();
      if (failed !== null) return Promise.resolve(failed);
      const message = log.find((candidate) => candidate.id === id);
      return Promise.resolve(message === undefined || removed.has(id) ? { status: "gone" } : { status: "ok", message });
    },
  };
}
