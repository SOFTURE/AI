// Data migrations: 0002 relabels the first versions addDraft stored before the `added` source existed.
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { createTestDrafts, type TestDrafts } from "./support.js";

let current: TestDrafts | undefined;

afterEach(async () => {
  await current?.database.close();
  current = undefined;
});

async function readMigration(name: string): Promise<string> {
  return readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
}

describe("0002_add_added_version_source", () => {
  it("relabels app-written first versions and keeps model-written and later versions", async () => {
    const test = (current = await createTestDrafts());
    const { client } = test.database;
    await client.exec(`
      INSERT INTO drafts.drafts (id, kind, subject_id, context, body, status, version, created_at, updated_at) VALUES
        ('00000000-0000-4000-8000-000000000001', 'reply', 'thread-1', '{}', 'App text.', 'pending', 2, now(), now()),
        ('00000000-0000-4000-8000-000000000002', 'reply', 'thread-2', '{}', 'Model text.', 'pending', 1, now(), now());
      INSERT INTO drafts.versions (draft_id, version, source, body, actor_id, model, created_at) VALUES
        ('00000000-0000-4000-8000-000000000001', 1, 'generated', 'App text.', NULL, NULL, now()),
        ('00000000-0000-4000-8000-000000000001', 2, 'edited', 'App text.', 'user-1', NULL, now()),
        ('00000000-0000-4000-8000-000000000002', 1, 'generated', 'Model text.', NULL, 'fake-model', now());
    `);
    await client.exec(`SET search_path TO drafts; ${await readMigration("0002_add_added_version_source.sql")} RESET search_path;`);
    const rows = await client.query<{ subject_id: string; version: number; source: string }>(
      "SELECT d.subject_id, v.version, v.source FROM drafts.versions v JOIN drafts.drafts d ON d.id = v.draft_id ORDER BY d.subject_id, v.version",
    );
    expect(rows.rows).toEqual([
      { subject_id: "thread-1", version: 1, source: "added" },
      { subject_id: "thread-1", version: 2, source: "edited" },
      { subject_id: "thread-2", version: 1, source: "generated" },
    ]);
  });

  it("refuses a source outside the list", async () => {
    const test = (current = await createTestDrafts());
    await expect(
      test.database.client.exec(`
        INSERT INTO drafts.drafts (id, kind, subject_id, context, body, status, version, created_at, updated_at)
          VALUES ('00000000-0000-4000-8000-000000000003', 'reply', 'thread-3', '{}', 'x', 'pending', 1, now(), now());
        INSERT INTO drafts.versions (draft_id, version, source, body, created_at)
          VALUES ('00000000-0000-4000-8000-000000000003', 1, 'imported', 'x', now());
      `),
    ).rejects.toThrow(/versions_source_check/);
  });
});
