// Deletion paths: an app's subject (deleteDrafts) and a deleted user's ids (the module's privacy contributor).
import { addDraft, approveDraft, deleteDrafts, editDraft, getDraft, listDrafts, rejectDraft, sendApprovedDraft } from "@softure-ai/drafts/server";
import { afterEach, describe, expect, it } from "vitest";
import manifestJson from "../module.json" with { type: "json" };
import { createTestDrafts, type TestDrafts } from "./support.js";

let current: TestDrafts | undefined;

afterEach(async () => {
  await current?.database.close();
  current = undefined;
});

const REPLY = { kind: "reply", subjectId: "thread-1", context: { from: "anna@example.com" } } as const;

async function countVersionRows(test: TestDrafts): Promise<number> {
  const result = await test.database.client.query<{ n: number }>("SELECT count(*)::int AS n FROM drafts.versions");
  return result.rows[0]?.n ?? -1;
}

async function addOrThrow(test: TestDrafts, input: Parameters<typeof addDraft>[1]): Promise<string> {
  const added = await addDraft(test.ctx, input);
  if (!added.ok) throw new Error(`addDraft refused: ${added.error}`);
  return added.value.id;
}

describe("deleteDrafts", () => {
  it("deletes every draft of the subject in every status with all its versions, and leaves other subjects", async () => {
    const test = (current = await createTestDrafts());
    await addOrThrow(test, { ...REPLY, body: "First answer." });
    const pending = await addOrThrow(test, { ...REPLY, body: "Second answer." });
    await editDraft(test.ctx, pending, { body: "Second answer, edited.", actorId: "user-1" });
    await addOrThrow(test, { ...REPLY, kind: "outreach", body: "Another kind." });
    const other = await addOrThrow(test, { ...REPLY, subjectId: "thread-2", body: "Someone else." });

    expect(await deleteDrafts(test.ctx, { subjectId: "thread-1" })).toEqual({ ok: true, value: { deletedDrafts: 3 } });

    expect(await listDrafts(test.ctx, { status: "all", subjectId: "thread-1" })).toEqual([]);
    expect((await listDrafts(test.ctx, { status: "all" })).map((draft) => draft.id)).toEqual([other]);
    expect(await countVersionRows(test)).toBe(1);
  });

  it("deletes only the given kind when one is named", async () => {
    const test = (current = await createTestDrafts());
    await addOrThrow(test, { ...REPLY, body: "Reply." });
    const outreach = await addOrThrow(test, { ...REPLY, kind: "outreach", body: "Outreach." });

    expect(await deleteDrafts(test.ctx, { subjectId: "thread-1", kind: "reply" })).toEqual({ ok: true, value: { deletedDrafts: 1 } });
    expect((await listDrafts(test.ctx, { status: "all", subjectId: "thread-1" })).map((draft) => draft.id)).toEqual([outreach]);
    expect(await deleteDrafts(test.ctx, { subjectId: "thread-9" })).toEqual({ ok: true, value: { deletedDrafts: 0 } });
  });

  it("refuses a subject or kind out of bounds", async () => {
    const test = (current = await createTestDrafts());
    expect(await deleteDrafts(test.ctx, { subjectId: "" })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await deleteDrafts(test.ctx, { subjectId: "x".repeat(201) })).toEqual({ ok: false, error: "drafts.invalid_input" });
    expect(await deleteDrafts(test.ctx, { subjectId: "thread-1", kind: "Not A Kind" })).toEqual({ ok: false, error: "drafts.invalid_input" });
  });

  it("leaves nothing to send for an approved draft whose send was already queued", async () => {
    const test = (current = await createTestDrafts());
    const id = await addOrThrow(test, { ...REPLY, body: "Yes." });
    await approveDraft(test.ctx, id, { actorId: "user-1" });

    await deleteDrafts(test.ctx, { subjectId: "thread-1" });

    expect(await sendApprovedDraft(test.ctx, id, { isLastAttempt: true })).toEqual({ kind: "skipped" });
    expect(test.sends.sent).toEqual([]);
  });
});

describe("the privacy contributor", () => {
  it("declares deletion only, in the module and in module.json", async () => {
    const test = (current = await createTestDrafts());
    const module = test.ctx.config.modules.find((candidate) => candidate.manifest.id === "drafts");
    expect(module?.manifest.privacy).toEqual({ exports: false, deletes: true });
    expect(manifestJson.privacy).toEqual({ exports: false, deletes: true });
  });

  it("clears the deleted user's ids from versions and decisions and keeps the drafts and other users' ids", async () => {
    const test = (current = await createTestDrafts());
    const first = await addOrThrow(test, { ...REPLY, actorId: "user-1", body: "Hello." });
    await editDraft(test.ctx, first, { body: "Hello there.", actorId: "user-2" });
    await rejectDraft(test.ctx, first, { actorId: "user-1" });
    const second = await addOrThrow(test, { ...REPLY, subjectId: "thread-2", actorId: "user-2", body: "Hi." });
    await approveDraft(test.ctx, second, { actorId: "user-2" });
    const contributor = test.ctx.config.modules.find((module) => module.manifest.id === "drafts")?.privacy;

    expect(await contributor?.deleteUserData?.(test.ctx, "user-1")).toEqual({ ok: true, value: undefined });

    const firstStored = await getDraft(test.ctx, first);
    expect(firstStored?.decidedBy).toBeNull();
    expect(firstStored?.versions.map((version) => version.actorId)).toEqual([null, "user-2"]);
    const secondStored = await getDraft(test.ctx, second);
    expect([secondStored?.decidedBy, secondStored?.versions.map((version) => version.actorId)]).toEqual(["user-2", ["user-2"]]);
  });
});
