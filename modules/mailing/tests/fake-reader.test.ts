// The test reader: an in-memory inbox with a history point, pages, an expired point, a deleted message and a failure.
import { mailing } from "@softure-ai/mailing";
import { fakeMailboxReader, fakeMailProvider } from "@softure-ai/mailing/testing";
import { describe, expect, it } from "vitest";

const signal = new AbortController().signal;

describe("fakeMailboxReader", () => {
  it("lists what arrived after a history point, in pages", async () => {
    const reader = fakeMailboxReader({ pageSize: 2 });
    const start = await reader.getCursor({ signal });
    const first = reader.deliver({ threadId: "t1" });
    reader.deliver({ threadId: "t2", text: "Two" });
    reader.deliver({ threadId: "t3" });
    expect(start).toEqual({ status: "ok", cursor: "0" });
    await expect(reader.listChanges("0", { signal })).resolves.toEqual({ status: "ok", messageIds: ["in-1", "in-2"], cursor: "2", hasMore: true });
    await expect(reader.listChanges("2", { signal })).resolves.toEqual({ status: "ok", messageIds: ["in-3"], cursor: "3", hasMore: false });
    await expect(reader.getMessage("in-1", { signal })).resolves.toEqual({ status: "ok", message: first });
    expect(first.fromAddress).toBe("bob@example.org");
  });

  it("expires old points, answers a removed message as gone and fails the next read once", async () => {
    const reader = fakeMailboxReader();
    reader.deliver({ threadId: "t1" });
    reader.expireCursors();
    await expect(reader.listChanges("0", { signal })).resolves.toEqual({ status: "cursor_expired" });
    await expect(reader.listChanges("1", { signal })).resolves.toEqual({ status: "ok", messageIds: [], cursor: "1", hasMore: false });
    reader.remove("in-1");
    await expect(reader.getMessage("in-1", { signal })).resolves.toEqual({ status: "gone" });
    reader.failNextRead({ status: "unavailable", httpStatus: 503 });
    await expect(reader.getCursor({ signal })).resolves.toEqual({ status: "unavailable", httpStatus: 503 });
    await expect(reader.getCursor({ signal })).resolves.toEqual({ status: "ok", cursor: "1" });
    expect(reader.reads).toBe(5);
  });

  it("lists what was received since a time, oldest first, the newest page when it is cut short", async () => {
    const reader = fakeMailboxReader({ pageSize: 2 });
    reader.deliver({ threadId: "t1", receivedAt: new Date("2026-12-01T09:00:00Z") });
    reader.deliver({ threadId: "t2", receivedAt: new Date("2026-12-01T10:00:00Z") });
    reader.deliver({ threadId: "t3", receivedAt: new Date("2026-12-01T11:00:00Z") });
    reader.deliver({ threadId: "t4", receivedAt: new Date("2026-12-01T12:00:00Z") });
    reader.remove("in-4");
    await expect(reader.listReceivedSince?.(new Date("2026-12-01T10:00:00Z"), { signal })).resolves.toEqual({ status: "ok", messageIds: ["in-2", "in-3"], hasMore: false });
    await expect(reader.listReceivedSince?.(new Date("2026-12-01T08:00:00Z"), { signal })).resolves.toEqual({ status: "ok", messageIds: ["in-2", "in-3"], hasMore: true });
    expect("listReceivedSince" in fakeMailboxReader({ listsReceived: false })).toBe(false);
  });

  it("is accepted as a mailbox reader, and anything else is refused", () => {
    const provider = fakeMailProvider();
    expect(() => mailing({ provider, from: "app@example.com", mailboxes: { sales: { from: "ann@example.com", provider, reader: fakeMailboxReader() } } })).not.toThrow();
    expect(() => mailing({ provider, from: "app@example.com", mailboxes: { sales: { from: "ann@example.com", provider, reader: { name: "x" } as never } } })).toThrow(/mailbox reader/);
    const listsNothing = { ...fakeMailboxReader(), listReceivedSince: "no" } as never;
    expect(() => mailing({ provider, from: "app@example.com", mailboxes: { sales: { from: "ann@example.com", provider, reader: listsNothing } } })).toThrow(/mailbox reader/);
  });
});
