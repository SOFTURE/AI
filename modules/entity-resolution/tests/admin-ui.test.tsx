// @vitest-environment happy-dom
// The admin page's lists render from rows prepared on the server: each review item with both sides and its Same and
// Different buttons, each merge with Undo while it stands, the suspicious entities, and the empty states. Buttons
// submit their row's id to their action and show its error under the row.
import { entityResolutionMessages, type AdminActionState } from "@softure-ai/entity-resolution";
import { MergeHistory, ReviewQueue, SuspiciousList, type MergeHistoryRow, type ReviewQueueRow } from "@softure-ai/entity-resolution/ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);

const en = entityResolutionMessages.en;

const REVIEW: ReviewQueueRow = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Score 0.78 · no_judge",
  left: { title: "Salon Ania", lines: ["piotrkowska 12 lodz", "maps"] },
  right: { title: "Salon Anny", lines: ["piotrkowska 14 lodz", "website"] },
  acceptLabel: "Merge Salon Ania and Salon Anny",
  rejectLabel: "Keep Salon Ania and Salon Anny apart",
};

const MERGE: MergeHistoryRow = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Ania Hair merged into Salon Ania",
  details: ["shared key · Dec 16, 2026, 1:00 PM", "shared key phone:+48601234567"],
  undoLabel: "Undo: Ania Hair merged into Salon Ania",
};

function createAction(field: string, answer: AdminActionState) {
  const sent: string[] = [];
  const action = (_previous: AdminActionState, formData: FormData): Promise<AdminActionState> => {
    const value = formData.get(field);
    sent.push(typeof value === "string" ? value : "");
    return Promise.resolve(answer);
  };
  return { sent, action };
}

describe("ReviewQueue", () => {
  it("lists each pair with both sides and buttons named after them", () => {
    const noop = createAction("review", { status: "done" });
    render(<ReviewQueue rows={[REVIEW]} acceptAction={noop.action} rejectAction={noop.action} messages={en} />);
    const list = screen.getByRole("list", { name: en.admin.review.title });
    expect(list.textContent).toContain("Salon Aniapiotrkowska 12 lodzmaps");
    expect(screen.getByRole("button", { name: REVIEW.acceptLabel }).textContent).toBe(en.admin.review.accept);
    expect(screen.getByRole("button", { name: REVIEW.rejectLabel }).textContent).toBe(en.admin.review.reject);
  });

  it("submits the item's id and shows the action's error", async () => {
    const accept = createAction("review", { status: "error", error: "entity-resolution.review_closed" });
    const reject = createAction("review", { status: "done" });
    render(<ReviewQueue rows={[REVIEW]} acceptAction={accept.action} rejectAction={reject.action} messages={en} />);
    fireEvent.click(screen.getByRole("button", { name: REVIEW.acceptLabel }));
    await waitFor(() => expect(screen.getByText(en.errors["entity-resolution.review_closed"])).toBeTruthy());
    expect(accept.sent).toEqual([REVIEW.id]);
    expect(reject.sent).toEqual([]);
  });

  it("says when nothing waits", () => {
    const noop = createAction("review", { status: "done" });
    render(<ReviewQueue rows={[]} acceptAction={noop.action} rejectAction={noop.action} messages={en} />);
    expect(screen.getByText(en.admin.review.empty)).toBeTruthy();
  });
});

describe("MergeHistory", () => {
  it("offers Undo on a standing row and submits its id", async () => {
    const undo = createAction("log", { status: "done" });
    render(<MergeHistory rows={[MERGE, { ...MERGE, id: "33333333-3333-4333-8333-333333333333", undoLabel: null }]} undoAction={undo.action} messages={en} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText(en.admin.merges.undone)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: MERGE.undoLabel ?? "" }));
    await waitFor(() => expect(undo.sent).toEqual([MERGE.id]));
  });

  it("says when there are no merges", () => {
    const undo = createAction("log", { status: "done" });
    render(<MergeHistory rows={[]} undoAction={undo.action} messages={en} />);
    expect(screen.getByText(en.admin.merges.empty)).toBeTruthy();
  });
});

describe("SuspiciousList", () => {
  it("lists the entities and says when there are none", () => {
    const { unmount } = render(<SuspiciousList rows={[{ id: "e:phone", title: "Galeria", details: "4 different phone values across 4 observations" }]} messages={en} />);
    expect(screen.getByRole("list", { name: en.admin.suspicious.title }).textContent).toBe("Galeria4 different phone values across 4 observations");
    unmount();
    render(<SuspiciousList rows={[]} messages={en} />);
    expect(screen.getByText(en.admin.suspicious.empty)).toBeTruthy();
  });
});
