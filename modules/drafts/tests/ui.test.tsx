// @vitest-environment happy-dom
// The draft view's approve and revise forms against stub actions, a decided draft without forms, the inbox, and the
// counts hook against a stub fetch.
import { draftsMessages } from "@softure-ai/drafts";
import { DraftsInbox, DraftView, useDraftCounts, type DraftViewActions, type DraftViewModel } from "@softure-ai/drafts/ui";
import type { ActionResult } from "@softure-ai/ui";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

const en = draftsMessages.en;

const DRAFT: DraftViewModel = {
  id: "5f0c2a8e-6a2b-4c1e-9d55-0d6f1b8a3c11",
  version: 2,
  heading: "reply: Shipping",
  statusLabel: "Waiting",
  isPending: true,
  title: "Shipping",
  body: "Yes, we ship to Berlin.",
  context: [{ label: "message", value: "Do you ship to Berlin?" }],
  notes: [],
  versions: [
    { version: 1, line: "Version 1, written by AI, Oct 21, 2026, 10:00 AM", feedback: null, title: "Shipping", body: "Yes." },
    { version: 2, line: "Version 2, edited, Oct 21, 2026, 10:01 AM, by user-2", feedback: null, title: "Shipping", body: "Yes, we ship to Berlin." },
  ],
  newerHref: null,
  inboxHref: "/drafts",
  timeZone: "Europe/Warsaw",
};

function stubActions(answer: ActionResult = { ok: true, value: undefined }) {
  const make = () => vi.fn<(formData: FormData) => Promise<ActionResult>>(() => Promise.resolve(answer));
  return { edit: make(), revise: make(), approve: make(), reject: make() } satisfies DraftViewActions;
}

async function submit(form: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.submit(form);
    await Promise.resolve();
  });
}

function formOf(name: string): HTMLFormElement {
  const form = screen.getByRole("button", { name }).closest("form");
  if (form === null) throw new Error(`no form around ${name}`);
  return form;
}

describe("DraftView", () => {
  it("approves with the draft id, the version the reviewer saw and the send time", async () => {
    const actions = stubActions();
    render(<DraftView draft={DRAFT} actions={actions} messages={en} />);
    expect(screen.getByText("Leave empty to send right after approval. Time in Europe/Warsaw.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(en.draft.sendAtLabel), { target: { value: "2026-10-22T09:30" } });
    await submit(formOf(en.draft.approve));
    const formData = actions.approve.mock.calls[0]?.[0];
    expect([formData?.get("draftId"), formData?.get("expectedVersion"), formData?.get("sendAt")]).toEqual([DRAFT.id, "2", "2026-10-22T09:30"]);
    expect(actions.reject).not.toHaveBeenCalled();
  });

  it("sends the reviewer's request for a change and shows a refusal in the module's copy", async () => {
    const actions = stubActions({ ok: false, error: "drafts.conflict" });
    render(<DraftView draft={DRAFT} actions={actions} messages={en} />);
    fireEvent.change(screen.getByLabelText(en.draft.reviseLabel), { target: { value: "More formal, please." } });
    await submit(formOf(en.draft.revise));
    const formData = actions.revise.mock.calls[0]?.[0];
    expect([formData?.get("draftId"), formData?.get("expectedVersion"), formData?.get("feedback")]).toEqual([DRAFT.id, "2", "More formal, please."]);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(en.errors["drafts.conflict"]));
    // The refused submit keeps what the reviewer typed.
    expect(screen.getByLabelText<HTMLTextAreaElement>(en.draft.reviseLabel).value).toBe("More formal, please.");
  });

  it("saves an edit of the title and body, and rejects", async () => {
    const actions = stubActions();
    render(<DraftView draft={DRAFT} actions={actions} messages={en} />);
    fireEvent.change(screen.getByLabelText(en.draft.bodyLabel), { target: { value: "Yes, in two days." } });
    await submit(formOf(en.draft.save));
    expect([actions.edit.mock.calls[0]?.[0].get("title"), actions.edit.mock.calls[0]?.[0].get("body")]).toEqual(["Shipping", "Yes, in two days."]);
    await submit(formOf(en.draft.reject));
    expect(actions.reject.mock.calls[0]?.[0].get("draftId")).toBe(DRAFT.id);
  });

  it("shows a decided draft's outcome, text and history without forms", () => {
    render(
      <DraftView
        draft={{ ...DRAFT, isPending: false, statusLabel: "Replaced", notes: [en.draft.superseded], newerHref: "/drafts/next-id" }}
        actions={stubActions()}
        messages={en}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(en.draft.superseded)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.draft.openNewer }).getAttribute("href")).toBe("/drafts/next-id");
    expect(screen.getByText("message: Do you ship to Berlin?")).toBeTruthy();
    expect(screen.getAllByText(/^Version \d/).map((line) => line.textContent)).toEqual([DRAFT.versions[1]?.line, DRAFT.versions[0]?.line]);
  });
});

describe("DraftsInbox", () => {
  it("lists the counters as filter links and each waiting draft with its link", () => {
    render(
      <DraftsInbox
        counters={[
          { key: "", label: "All: 2", href: "/drafts", isCurrent: false },
          { key: "reply", label: "reply: 2", href: "/drafts?kind=reply", isCurrent: true },
        ]}
        rows={[{ id: "a", href: "/drafts/a", kindLabel: "reply", title: "Shipping", excerpt: "Yes, we ship.", meta: "Written Oct 21" }]}
        messages={en}
      />,
    );
    expect(screen.getByRole("navigation", { name: en.inbox.countsLabel })).toBeTruthy();
    expect(screen.getByRole("link", { name: "reply: 2" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: en.inbox.open }).getAttribute("href")).toBe("/drafts/a");
  });

  it("says when nothing is waiting", () => {
    render(<DraftsInbox counters={[]} rows={[]} messages={en} />);
    expect(screen.getByText(en.inbox.empty)).toBeTruthy();
  });
});

describe("useDraftCounts", () => {
  it("reads the counts route and keeps the last counts when a read fails", async () => {
    const answers = [Response.json({ total: 3, byKind: { reply: 3 } }), new Response("down", { status: 503 })];
    const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(answers.shift() ?? Response.json({ total: 0, byKind: {} })));
    const { result } = renderHook(() => useDraftCounts({ url: "/api/softure/drafts/counts", intervalMs: 0, fetcher }));
    await waitFor(() => expect(result.current.counts).toEqual({ total: 3, byKind: { reply: 3 } }));
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/softure/drafts/counts");
    await act(() => result.current.refresh());
    expect(result.current).toMatchObject({ counts: { total: 3, byKind: { reply: 3 } }, hasError: true });
    await act(() => result.current.refresh());
    expect(result.current).toMatchObject({ counts: { total: 0, byKind: {} }, hasError: false });
  });
});
