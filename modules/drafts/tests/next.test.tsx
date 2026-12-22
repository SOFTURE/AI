// The Next adapter with Next's request scope replaced: `notFound` throws, `revalidatePath` is recorded, the guard is a
// stub, and the config hands the test PGlite to the pages, actions and counts route through `database.handle`, so
// the real reads and writes run.
import { defineSoftureConfig, err, ok } from "@softure-ai/core";
import { clearSoftureConfig, registerSoftureConfig } from "@softure-ai/core/next";
import { closeConfiguredDatabases, createPgliteHandle } from "@softure-ai/db";
import type { DraftsOptionsInput, DraftsPanelGuard } from "@softure-ai/drafts";
import { approveDraftAction, draftCountsRoute, DraftPage, DraftsPage, editDraftAction, rejectDraftAction, reviseDraftAction } from "@softure-ai/drafts/next";
import { addDraft, getDraft } from "@softure-ai/drafts/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestDrafts, type TestDrafts } from "./support.js";

const scope = vi.hoisted(() => ({ isReviewer: true, checkedRoles: [] as string[], revalidated: [] as string[] }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("test: notFound");
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => {
    scope.revalidated.push(path);
  },
}));

const guard: DraftsPanelGuard = {
  requireRole: (role) => {
    scope.checkedRoles.push(role);
    if (!scope.isReviewer) throw new Error("test: notFound");
    return Promise.resolve({ id: "reviewer-1" });
  },
  authorizeRole: (role) => {
    scope.checkedRoles.push(role);
    return Promise.resolve(scope.isReviewer ? ok({ id: "reviewer-1" }) : err("auth.forbidden"));
  },
};

afterEach(async () => {
  clearSoftureConfig();
  // The configured handle wraps the test PGlite, so closing it closes the test database too.
  await closeConfiguredDatabases();
  scope.isReviewer = true;
  scope.checkedRoles.length = 0;
  scope.revalidated.length = 0;
});

const REPLY = { kind: "reply", subjectId: "thread-1", context: { message: "Do you ship to Berlin?" }, title: "Shipping", body: "Yes, we do." } as const;

async function start(options: Partial<DraftsOptionsInput> = { panelGuard: guard, panelRole: "support" }): Promise<TestDrafts> {
  const test = await createTestDrafts({ answers: [{ kind: "text", text: "Dear customer, yes." }], options });
  const client = test.database.client;
  registerSoftureConfig(defineSoftureConfig({ ...test.ctx.config, modules: [...test.ctx.config.modules], database: { url: "pglite://", handle: () => createPgliteHandle(client) } }));
  return test;
}

async function seed(test: TestDrafts): Promise<string> {
  const created = await addDraft(test.ctx, REPLY);
  if (!created.ok) throw new Error("refused");
  return created.value.id;
}

function form(fields: Readonly<Record<string, string>>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("DraftsPage and DraftPage", () => {
  it("list waiting drafts with counters for the panel role, and show one draft with its forms", async () => {
    const test = await start();
    const id = await seed(test);
    await addDraft(test.ctx, { ...REPLY, kind: "outreach", subjectId: "lead-1", title: null, body: "Hello from Acme." });
    const inbox = renderToStaticMarkup(await DraftsPage({ searchParams: Promise.resolve({ kind: "reply" }) }));
    expect(scope.checkedRoles).toEqual(["support"]);
    expect(inbox).toContain("All: 2");
    expect(inbox).toContain('href="/drafts?kind=reply" aria-current="page"');
    expect(inbox).toContain("Shipping");
    expect(inbox).not.toContain("Hello from Acme.");
    expect(inbox).toContain(`href="/drafts/${id}"`);
    const page = renderToStaticMarkup(await DraftPage({ params: Promise.resolve({ id }) }));
    expect(page).toContain("reply: Shipping");
    expect(page).toContain("Approve and send");
    expect(page).toContain("message: Do you ship to Berlin?");
    expect(page).toContain("Version 1, written by the app");
  });

  it("are not found without a guard, for an unknown draft, and for anyone without the role", async () => {
    await start({});
    await expect(DraftsPage()).rejects.toThrow("test: notFound");
    clearSoftureConfig();
    await closeConfiguredDatabases();
    await start();
    await expect(DraftPage({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("test: notFound");
    scope.isReviewer = false;
    await expect(DraftsPage()).rejects.toThrow("test: notFound");
  });
});

describe("the draft actions", () => {
  it("edit, revise and approve with the reviewer's id from the guard, then revalidate the inbox", async () => {
    const test = await start();
    const id = await seed(test);
    expect(await editDraftAction(form({ draftId: id, expectedVersion: "1", title: "Shipping", body: "Yes, in two days." }))).toEqual({ ok: true, value: undefined });
    expect(await reviseDraftAction(form({ draftId: id, expectedVersion: "2", feedback: "More formal." }))).toEqual({ ok: true, value: undefined });
    expect(await approveDraftAction(form({ draftId: id, expectedVersion: "3", sendAt: "2027-06-01T09:30" }))).toEqual({ ok: true, value: undefined });
    const draft = await getDraft(test.ctx, id);
    expect(draft?.versions.map((version) => [version.source, version.actorId])).toEqual([
      ["added", null],
      ["edited", "reviewer-1"],
      ["revised", "reviewer-1"],
    ]);
    // 09:30 in Warsaw on 1 June 2027 (summer time) is 07:30 UTC; the adapter runs on the wall clock.
    expect(draft).toMatchObject({ status: "approved", decidedBy: "reviewer-1", body: "Dear customer, yes.", sendAt: new Date("2027-06-01T07:30:00Z") });
    expect(scope.revalidated).toEqual(["/drafts", "/drafts", "/drafts"]);
  });

  it("answer a stale version with drafts.conflict, a bad time with drafts.invalid_input, and refuse without the role", async () => {
    const test = await start();
    const id = await seed(test);
    expect(await rejectDraftAction(form({ draftId: id, expectedVersion: "4" }))).toEqual({ ok: false, error: "drafts.conflict" });
    expect(await approveDraftAction(form({ draftId: id, sendAt: "tomorrow" }))).toEqual({ ok: false, error: "drafts.invalid_input" });
    scope.isReviewer = false;
    expect(await rejectDraftAction(form({ draftId: id }))).toEqual({ ok: false, error: "auth.forbidden" });
    expect((await getDraft(test.ctx, id))?.status).toBe("pending");
    expect(scope.revalidated).toEqual([]);
  });

  it("refuse every caller while the app has not passed a guard", async () => {
    const test = await start({});
    const id = await seed(test);
    expect(await rejectDraftAction(form({ draftId: id }))).toEqual({ ok: false, error: "drafts.forbidden" });
  });
});

describe("draftCountsRoute", () => {
  it("answers the pending counts for the panel role, 403 for anyone else and 404 without a guard", async () => {
    const test = await start();
    await seed(test);
    const response = await draftCountsRoute();
    expect([response.status, response.headers.get("cache-control"), await response.json()]).toEqual([200, "no-store", { total: 1, byKind: { reply: 1 } }]);
    scope.isReviewer = false;
    expect((await draftCountsRoute()).status).toBe(403);
    clearSoftureConfig();
    await closeConfiguredDatabases();
    await start({});
    expect((await draftCountsRoute()).status).toBe(404);
  });
});
