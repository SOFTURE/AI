// Drafts and versions: generation through the model (plain and structured), app-written drafts, supersede per
// subject and kind, edits and revisions as versions, conflicts, decisions, lists and counts.
import {
  addDraft,
  approveDraft,
  countPendingDrafts,
  createDraft,
  editDraft,
  getDraft,
  listDrafts,
  rejectDraft,
  requestRevision,
  updateDraftContext,
} from "@softure-ai/drafts/server";
import { defineDraftKind, draftsTable } from "@softure-ai/drafts";
import { tool } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestDrafts, getPromptText, MINUTE_MS, NOW, replySchema, type TestDrafts } from "./support.js";

let current: TestDrafts | undefined;

afterEach(async () => {
  await current?.database.close();
  current = undefined;
});

const REPLY = { kind: "reply", subjectId: "thread-1", context: { message: "Do you ship to Berlin?" } } as const;

describe("createDraft", () => {
  it("asks the model with the kind's prompt and stores a pending draft with its first version", async () => {
    const test = (current = await createTestDrafts());
    const result = await createDraft(test.ctx, { ...REPLY, actorId: "user-1" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({ kind: "reply", subjectId: "thread-1", status: "pending", version: 1, title: null, body: "Hello, thanks for your message." });
    expect(result.value.context).toEqual({ message: "Do you ship to Berlin?" });
    expect(result.value.versions).toEqual([
      { version: 1, source: "generated", title: null, body: "Hello, thanks for your message.", feedback: null, actorId: "user-1", model: "fake-model", createdAt: NOW },
    ]);
    expect(getPromptText(test.model, 0)).toContain("Answer this message: Do you ship to Berlin?");
    expect(getPromptText(test.model, 0)).toContain("You answer customer mail.");
  });

  it("turns structured output into the title and body", async () => {
    const test = (current = await createTestDrafts({ answers: [{ kind: "output", value: { subject: " Hello from Acme ", text: "We met at the fair." } }] }));
    const result = await createDraft(test.ctx, { kind: "outreach", subjectId: "lead-7", context: {} });
    expect(result.ok && { title: result.value.title, body: result.value.body }).toEqual({ title: "Hello from Acme", body: "We met at the fair." });
  });

  it("writes nothing when the model fails or answers nothing usable", async () => {
    const test = (current = await createTestDrafts({ answers: [{ kind: "unavailable" }, { kind: "output", value: { subject: "x", text: "  " } }] }));
    expect(await createDraft(test.ctx, REPLY)).toEqual({ ok: false, error: "llm.unavailable" });
    expect(await createDraft(test.ctx, { kind: "outreach", subjectId: "lead-7", context: {} })).toEqual({ ok: false, error: "drafts.invalid_output" });
    expect(await listDrafts(test.ctx, { status: "all" })).toEqual([]);
  });

  it("refuses an unknown kind and input out of bounds before calling the model", async () => {
    const test = (current = await createTestDrafts());
    expect(await createDraft(test.ctx, { ...REPLY, kind: "post" })).toEqual({ ok: false, error: "drafts.unknown_kind" });
    expect(await createDraft(test.ctx, { ...REPLY, subjectId: "" })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await createDraft(test.ctx, { ...REPLY, context: { big: "x".repeat(200_001) } })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(test.model.doGenerateCalls).toHaveLength(0);
  });
});

describe("a kind with tools", () => {
  function buildSearchTool() {
    const execute = vi.fn(async ({ query }: { query: string }) => Promise.resolve(`About ${query}: a clinic in Krakow since 2019.`));
    return { execute, search: tool({ description: "Searches the web.", inputSchema: z.object({ query: z.string() }), execute }) };
  }

  function getToolNames(test: TestDrafts, index: number): string[] {
    return (test.model.doGenerateCalls[index]?.tools ?? []).map((sent) => sent.name);
  }

  it("lets the model call the kind's tools before it writes, within maxSteps", async () => {
    const { execute, search } = buildSearchTool();
    const test = (current = await createTestDrafts({
      answers: [{ kind: "tool-call", toolName: "search", input: { query: "lead-7" } }, { kind: "output", value: { subject: "Hello", text: "Congratulations on seven years in Krakow." } }],
      options: {
        kinds: {
          outreach: defineDraftKind({
            buildPrompt: ({ subjectId }) => ({ prompt: `Research ${subjectId}, then write a first message.` }),
            output: { schema: replySchema, toDraft: (output) => ({ title: output.subject, body: output.text }) },
            tools: { search },
            maxSteps: 3,
          }),
        },
      },
    }));
    const result = await createDraft(test.ctx, { kind: "outreach", subjectId: "lead-7", context: {} });
    expect(result.ok && { title: result.value.title, body: result.value.body }).toEqual({ title: "Hello", body: "Congratulations on seven years in Krakow." });
    expect(execute.mock.calls.map(([input]) => input)).toEqual([{ query: "lead-7" }]);
    expect(test.model.doGenerateCalls).toHaveLength(2);
    expect(getToolNames(test, 0)).toEqual(["search"]);
    expect(getPromptText(test.model, 1)).toContain("a clinic in Krakow since 2019.");
  });

  it("builds the tools for the draft's subject and context, again for a revision", async () => {
    const { execute, search } = buildSearchTool();
    const builder = vi.fn(() => ({ search }));
    const test = (current = await createTestDrafts({
      answers: [
        { kind: "tool-call", toolName: "search", input: { query: "first" } },
        { kind: "text", text: "First version." },
        { kind: "tool-call", toolName: "search", input: { query: "revision" } },
        { kind: "text", text: "Revised version." },
      ],
      options: { kinds: { reply: { buildPrompt: () => ({ prompt: "Write a reply." }), tools: builder, maxSteps: 2 } } },
    }));
    const created = await createDraft(test.ctx, REPLY);
    if (!created.ok) throw new Error("refused");
    const revised = await requestRevision(test.ctx, created.value.id, { feedback: "Shorter.", actorId: "user-2" });
    expect(revised.ok && revised.value.body).toBe("Revised version.");
    const input = { kind: "reply", subjectId: "thread-1", context: { message: "Do you ship to Berlin?" } };
    expect(builder.mock.calls).toEqual([[input], [input]]);
    expect(execute.mock.calls.map(([call]) => call)).toEqual([{ query: "first" }, { query: "revision" }]);
    expect(getToolNames(test, 2)).toEqual(["search"]);
    expect(getPromptText(test.model, 3)).toContain("About revision");
  });

  it("sends no tools for a kind without them", async () => {
    const test = (current = await createTestDrafts());
    await createDraft(test.ctx, REPLY);
    expect(test.model.doGenerateCalls).toHaveLength(1);
    expect(test.model.doGenerateCalls[0]?.tools).toBeUndefined();
  });
});

describe("supersede", () => {
  it("keeps one pending draft per subject and kind, linking the old one to the new", async () => {
    const test = (current = await createTestDrafts());
    const first = await addDraft(test.ctx, { ...REPLY, body: "First answer." });
    test.clock.advance(MINUTE_MS);
    const second = await addDraft(test.ctx, { ...REPLY, body: "Answer to the newer message." });
    test.clock.advance(MINUTE_MS);
    const other = await addDraft(test.ctx, { ...REPLY, kind: "outreach", body: "Another kind, same subject." });
    if (!first.ok || !second.ok || !other.ok) throw new Error("drafts were refused");
    const old = await getDraft(test.ctx, first.value.id);
    expect(old).toMatchObject({ status: "superseded", supersededBy: second.value.id, decidedAt: new Date(NOW.getTime() + MINUTE_MS), decidedBy: null });
    expect((await listDrafts(test.ctx)).map((draft) => draft.body)).toEqual(["Another kind, same subject.", "Answer to the newer message."]);
    expect(await countPendingDrafts(test.ctx)).toEqual({ total: 2, byKind: { outreach: 1, reply: 1 } });
  });

  it("is a database invariant: a second pending row for the pair is refused", async () => {
    const test = (current = await createTestDrafts());
    await addDraft(test.ctx, { ...REPLY, body: "First answer." });
    const row = { kind: "reply", subjectId: "thread-1", context: {}, body: "Sneaked in.", status: "pending" as const, version: 1, createdAt: NOW, updatedAt: NOW };
    await expect(test.database.db.insert(draftsTable).values(row)).rejects.toThrow();
  });

  it("does not touch an approved draft of the same subject", async () => {
    const test = (current = await createTestDrafts());
    const first = await addDraft(test.ctx, { ...REPLY, body: "First answer." });
    if (!first.ok) throw new Error("refused");
    await approveDraft(test.ctx, first.value.id, { actorId: "user-1" });
    await addDraft(test.ctx, { ...REPLY, body: "Second answer." });
    expect((await getDraft(test.ctx, first.value.id))?.status).toBe("approved");
  });
});

describe("versions", () => {
  it("marks a draft the app wrote itself as added, not as written by the model", async () => {
    const test = (current = await createTestDrafts());
    const added = await addDraft(test.ctx, { ...REPLY, actorId: "user-1", body: "Yes, we do." });
    if (!added.ok) throw new Error("refused");
    const stored = await getDraft(test.ctx, added.value.id);
    expect(stored?.versions).toEqual([{ version: 1, source: "added", title: null, body: "Yes, we do.", feedback: null, actorId: "user-1", model: null, createdAt: NOW }]);
    const generated = await createDraft(test.ctx, { ...REPLY, subjectId: "thread-2" });
    expect(generated.ok && generated.value.versions.map((version) => version.source)).toEqual(["generated"]);
  });

  it("stores a person's edit as the next version and keeps the history", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, title: "Shipping", body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    test.clock.advance(MINUTE_MS);
    const edited = await editDraft(test.ctx, created.value.id, { body: "Yes, we ship to Berlin in 2 days.", actorId: "user-2", expectedVersion: 1 });
    expect(edited.ok && edited.value).toMatchObject({ version: 2, title: "Shipping", body: "Yes, we ship to Berlin in 2 days." });
    expect(edited.ok && edited.value.versions.map((version) => [version.version, version.source, version.actorId, version.body])).toEqual([
      [1, "added", null, "Yes, we do."],
      [2, "edited", "user-2", "Yes, we ship to Berlin in 2 days."],
    ]);
    const cleared = await editDraft(test.ctx, created.value.id, { title: "", body: "Yes, we ship to Berlin in 2 days.", actorId: "user-2" });
    expect(cleared.ok && [cleared.value.version, cleared.value.title]).toEqual([3, null]);
  });

  it("stores nothing for an edit that changes nothing", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    const same = await editDraft(test.ctx, created.value.id, { body: "  Yes, we do. ", actorId: "user-2" });
    expect(same.ok && same.value.versions).toHaveLength(1);
  });

  it("revises through the model with the current text and the feedback", async () => {
    const test = (current = await createTestDrafts({ answers: [{ kind: "text", text: "Hi! Yes, we ship to Berlin." }, { kind: "text", text: "Dear customer, yes, we ship to Berlin." }] }));
    const created = await createDraft(test.ctx, REPLY);
    if (!created.ok) throw new Error("refused");
    test.clock.advance(MINUTE_MS);
    const revised = await requestRevision(test.ctx, created.value.id, { feedback: "More formal, please.", actorId: "user-2", expectedVersion: 1 });
    expect(revised.ok && revised.value).toMatchObject({ version: 2, body: "Dear customer, yes, we ship to Berlin.", status: "pending" });
    expect(revised.ok && revised.value.versions[1]).toEqual({
      version: 2,
      source: "revised",
      title: null,
      body: "Dear customer, yes, we ship to Berlin.",
      feedback: "More formal, please.",
      actorId: "user-2",
      model: "fake-model",
      createdAt: new Date(NOW.getTime() + MINUTE_MS),
    });
    const prompt = getPromptText(test.model, 1);
    expect(prompt).toContain("Answer this message: Do you ship to Berlin?");
    expect(prompt).toContain("Hi! Yes, we ship to Berlin.");
    expect(prompt).toContain("More formal, please.");
  });

  it("uses the kind's own revision prompt when it has one", async () => {
    const test = (current = await createTestDrafts({
      options: {
        kinds: {
          reply: {
            buildPrompt: () => ({ prompt: "Write a reply." }),
            buildRevisionPrompt: ({ body, feedback }) => ({ prompt: `Change "${body}" so that: ${feedback}` }),
          },
        },
      },
    }));
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes." });
    if (!created.ok) throw new Error("refused");
    await requestRevision(test.ctx, created.value.id, { feedback: "say more", actorId: "user-2" });
    expect(getPromptText(test.model, 0)).toContain('Change \\"Yes.\\" so that: say more');
  });

  it("answers drafts.conflict for a version the reviewer did not see, and keeps the draft as it was", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    await editDraft(test.ctx, created.value.id, { body: "Yes, we do ship.", actorId: "user-2" });
    expect(await editDraft(test.ctx, created.value.id, { body: "Stale edit.", actorId: "user-3", expectedVersion: 1 })).toEqual({ ok: false, error: "drafts.conflict" });
    expect(await requestRevision(test.ctx, created.value.id, { feedback: "Shorter.", actorId: "user-3", expectedVersion: 1 })).toEqual({ ok: false, error: "drafts.conflict" });
    expect(await approveDraft(test.ctx, created.value.id, { actorId: "user-3", expectedVersion: 1 })).toEqual({ ok: false, error: "drafts.conflict" });
    expect((await getDraft(test.ctx, created.value.id))?.body).toBe("Yes, we do ship.");
    expect(test.model.doGenerateCalls).toHaveLength(0);
  });

  it("refuses any change to a decided draft", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    expect(await rejectDraft(test.ctx, created.value.id, { actorId: "user-2" })).toMatchObject({ ok: true, value: { status: "rejected", decidedBy: "user-2", decidedAt: NOW } });
    for (const result of [
      await editDraft(test.ctx, created.value.id, { body: "Too late.", actorId: "user-2" }),
      await requestRevision(test.ctx, created.value.id, { feedback: "Too late.", actorId: "user-2" }),
      await approveDraft(test.ctx, created.value.id, { actorId: "user-2" }),
      await rejectDraft(test.ctx, created.value.id, { actorId: "user-2" }),
    ]) {
      expect(result).toEqual({ ok: false, error: "drafts.not_pending" });
    }
  });

  it("answers drafts.not_found for an unknown or malformed id", async () => {
    const test = (current = await createTestDrafts());
    expect(await getDraft(test.ctx, "not-an-id")).toBeNull();
    expect(await approveDraft(test.ctx, "00000000-0000-4000-8000-000000000000", { actorId: "user-1" })).toEqual({ ok: false, error: "drafts.not_found" });
    expect(await editDraft(test.ctx, "nope", { body: "x", actorId: "user-1" })).toEqual({ ok: false, error: "drafts.not_found" });
  });
});

describe("listDrafts", () => {
  it("lists newest first, pending by default, filtered by status, kind and subject", async () => {
    const test = (current = await createTestDrafts());
    const a = await addDraft(test.ctx, { ...REPLY, subjectId: "thread-a", body: "A" });
    test.clock.advance(MINUTE_MS);
    await addDraft(test.ctx, { ...REPLY, subjectId: "thread-b", body: "B" });
    test.clock.advance(MINUTE_MS);
    await addDraft(test.ctx, { ...REPLY, kind: "outreach", subjectId: "lead-1", body: "C" });
    if (!a.ok) throw new Error("refused");
    await rejectDraft(test.ctx, a.value.id, { actorId: "user-1" });
    expect((await listDrafts(test.ctx)).map((draft) => draft.body)).toEqual(["C", "B"]);
    expect((await listDrafts(test.ctx, { status: "all" })).map((draft) => draft.body)).toEqual(["C", "B", "A"]);
    expect((await listDrafts(test.ctx, { status: "rejected" })).map((draft) => draft.body)).toEqual(["A"]);
    expect((await listDrafts(test.ctx, { kind: "reply" })).map((draft) => draft.body)).toEqual(["B"]);
    expect((await listDrafts(test.ctx, { status: "all", subjectId: "lead-1" })).map((draft) => draft.body)).toEqual(["C"]);
    expect(await countPendingDrafts(test.ctx)).toEqual({ total: 2, byKind: { outreach: 1, reply: 1 } });
  });
});

describe("the context of the current version", () => {
  it("merges a revision's context patch in the same write, and the model sees the merged context", async () => {
    const test = (current = await createTestDrafts({ answers: [{ kind: "text", text: "Yes, we ship to Berlin." }, { kind: "text", text: "Yes, to Munich too." }] }));
    const created = await createDraft(test.ctx, { ...REPLY, context: { message: "Do you ship to Berlin?", facts: ["berlin"], request: "Mention Munich." } });
    if (!created.ok) throw new Error("refused");
    const revised = await requestRevision(test.ctx, created.value.id, {
      feedback: "Mention Munich.",
      actorId: "user-2",
      expectedVersion: 1,
      contextPatch: { message: "Do you ship to Munich?", facts: ["berlin", "munich"], request: null },
    });
    expect(revised.ok && [revised.value.version, revised.value.context]).toEqual([2, { message: "Do you ship to Munich?", facts: ["berlin", "munich"] }]);
    expect(getPromptText(test.model, 1)).toContain("Answer this message: Do you ship to Munich?");
    expect((await getDraft(test.ctx, created.value.id))?.context).toEqual({ message: "Do you ship to Munich?", facts: ["berlin", "munich"] });
  });

  it("keeps the context when a revision fails or comes too late", async () => {
    const test = (current = await createTestDrafts({ answers: [{ kind: "unavailable" }] }));
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes." });
    if (!created.ok) throw new Error("refused");
    expect(await requestRevision(test.ctx, created.value.id, { feedback: "More.", actorId: "user-2", contextPatch: { facts: [] } })).toEqual({ ok: false, error: "llm.unavailable" });
    await editDraft(test.ctx, created.value.id, { body: "Yes, we do.", actorId: "user-2" });
    expect(await requestRevision(test.ctx, created.value.id, { feedback: "More.", actorId: "user-2", expectedVersion: 1, contextPatch: { facts: [] } })).toEqual({
      ok: false,
      error: "drafts.conflict",
    });
    expect((await getDraft(test.ctx, created.value.id))?.context).toEqual(REPLY.context);
  });

  it("merges an edit's context patch with the new version, and on its own when the text is unchanged", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    const edited = await editDraft(test.ctx, created.value.id, { body: "Yes, in 2 days.", actorId: "user-2", contextPatch: { unsourced: ["2 days"] } });
    expect(edited.ok && [edited.value.version, edited.value.context]).toEqual([2, { ...REPLY.context, unsourced: ["2 days"] }]);
    const same = await editDraft(test.ctx, created.value.id, { body: "Yes, in 2 days.", actorId: "user-2", expectedVersion: 2, contextPatch: { unsourced: null } });
    expect(same.ok && [same.value.versions.length, same.value.context]).toEqual([2, REPLY.context]);
  });

  it("patches a pending draft's context without a new version", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    test.clock.advance(MINUTE_MS);
    const noted = await updateDraftContext(test.ctx, created.value.id, { patch: { pendingRevision: { feedback: "Shorter.", version: 1 } }, expectedVersion: 1 });
    expect(noted.ok && noted.value).toMatchObject({
      version: 1,
      context: { ...REPLY.context, pendingRevision: { feedback: "Shorter.", version: 1 } },
      updatedAt: new Date(NOW.getTime() + MINUTE_MS),
    });
    const cleared = await updateDraftContext(test.ctx, created.value.id, { patch: { pendingRevision: null, missing: null } });
    expect(cleared.ok && cleared.value.context).toEqual(REPLY.context);
    expect((await getDraft(test.ctx, created.value.id))?.versions).toHaveLength(1);
  });

  it("refuses a context patch for a newer version, a decided or unknown draft, and a context over the limit", async () => {
    const test = (current = await createTestDrafts());
    const created = await addDraft(test.ctx, { ...REPLY, context: { big: "x".repeat(150_000) }, body: "Yes, we do." });
    if (!created.ok) throw new Error("refused");
    await editDraft(test.ctx, created.value.id, { body: "Yes, we ship.", actorId: "user-2" });
    expect(await updateDraftContext(test.ctx, created.value.id, { patch: { note: "a" }, expectedVersion: 1 })).toEqual({ ok: false, error: "drafts.conflict" });
    expect(await updateDraftContext(test.ctx, created.value.id, { patch: { more: "x".repeat(60_000) } })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await editDraft(test.ctx, created.value.id, { body: "Yes.", actorId: "user-2", contextPatch: { more: "x".repeat(60_000) } })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await updateDraftContext(test.ctx, created.value.id, { patch: [] as unknown as Record<string, unknown> })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await updateDraftContext(test.ctx, "00000000-0000-4000-8000-000000000000", { patch: {} })).toEqual({ ok: false, error: "drafts.not_found" });
    await rejectDraft(test.ctx, created.value.id, { actorId: "user-2" });
    expect(await updateDraftContext(test.ctx, created.value.id, { patch: { note: "a" } })).toEqual({ ok: false, error: "drafts.not_pending" });
    expect((await getDraft(test.ctx, created.value.id))?.context).toEqual({ big: "x".repeat(150_000) });
  });
});
