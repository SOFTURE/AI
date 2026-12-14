// The archive tier: a file moves to the archive storage and back only through a checked copy, reads, links and
// deletes follow its tier, and a failed or racing move leaves the file where it was.
import type { StoredFile } from "@softure-ai/files";
import { archiveFile, deleteFile, findFile, getOwnerUsage, getStorageKey, openFile, pruneFiles, restoreFile, saveFile, serveStoredFile } from "@softure-ai/files/server";
import { createMemoryStorage, type MemoryStorage } from "@softure-ai/files/testing";
import { filesTable, type FileStorage } from "@softure-ai/files";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALICE, BOB, chunked, closeTestFiles, createTestFiles, HOUR_MS, readText, type TestFiles } from "./support.js";

const DIGITS = "0123456789";
const UNKNOWN_ID = "3f1c2b4a-5d6e-4f70-8192-a3b4c5d6e7f8";

interface Overrides {
  readonly put?: (body: AsyncIterable<Uint8Array>, key: string) => Promise<void>;
  readonly get?: FileStorage["get"];
  readonly head?: FileStorage["head"];
  readonly delete?: FileStorage["delete"];
}

/** A storage that answers like `base` except for the methods given. */
function wrapStorage(base: FileStorage, overrides: Overrides): FileStorage {
  return {
    kind: base.kind,
    put: overrides.put ?? ((body, key) => base.put(body, key)),
    get: overrides.get ?? ((key, range) => base.get(key, range)),
    head: overrides.head ?? ((key) => base.head(key)),
    delete: overrides.delete ?? ((key) => base.delete(key)),
  };
}

async function* corrupted(body: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  for await (const chunk of body) yield chunk.map((byte) => byte ^ 1);
}

describe("the archive tier", () => {
  let test: TestFiles;
  let archive: MemoryStorage;

  async function setUp(archiveStorage?: (memory: MemoryStorage) => FileStorage): Promise<void> {
    archive = createMemoryStorage();
    test = await createTestFiles({ files: { archive: archiveStorage === undefined ? archive : archiveStorage(archive) } });
  }

  async function save(options: { ttlSeconds?: number } = {}): Promise<StoredFile> {
    const saved = await saveFile(test.ctx, { ownerId: ALICE, body: chunked(DIGITS), name: "digits.txt", contentType: "text/plain", ...options });
    if (!saved.ok) throw new Error(`setup: ${saved.error}`);
    return saved.value;
  }

  async function readTier(fileId: string): Promise<string | undefined> {
    const [row] = await test.database.db.select({ tier: filesTable.tier }).from(filesTable).where(eq(filesTable.id, fileId));
    return row?.tier;
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    await closeTestFiles();
  });

  it("saves new files in the main storage", async () => {
    await setUp();
    const file = await save();

    expect(file.tier).toBe("main");
    expect([...test.storage.objects().keys()]).toEqual([getStorageKey(file.id)]);
    expect(archive.objects().size).toBe(0);
  });

  it("moves a file to the archive, where reads, ranges and the owner's view find it", async () => {
    await setUp();
    const file = await save();

    const archived = await archiveFile(test.ctx, file.id, { ownerId: ALICE });

    expect(archived).toEqual({ ok: true, value: { ...file, tier: "archive" } });
    expect(test.storage.objects().size).toBe(0);
    expect(Buffer.from(archive.objects().get(getStorageKey(file.id)) ?? []).toString()).toBe(DIGITS);
    expect(await findFile(test.ctx, file.id)).toEqual({ ...file, tier: "archive" });
    const opened = await openFile(test.ctx, file.id, { range: { start: 2, end: 4 } });
    if (!opened.ok) throw new Error(opened.error);
    expect(await readText(opened.value.body)).toBe("234");
    const served = await serveStoredFile(test.ctx, file.id, new Request("https://app.example.com/media/file"), { ownerId: ALICE });
    expect(served.status).toBe(200);
    expect(await served.text()).toBe(DIGITS);
  });

  it("answers an archived file as it is when asked to archive it again", async () => {
    await setUp();
    const file = await save();
    await archiveFile(test.ctx, file.id);
    const putSpy = vi.spyOn(archive, "put");

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: true, value: { ...file, tier: "archive" } });
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("brings an archived file back to the main storage and removes the archive copy", async () => {
    await setUp();
    const file = await save();
    await archiveFile(test.ctx, file.id);

    expect(await restoreFile(test.ctx, file.id, { ownerId: ALICE })).toEqual({ ok: true, value: file });
    expect(archive.objects().size).toBe(0);
    expect(Buffer.from(test.storage.objects().get(getStorageKey(file.id)) ?? []).toString()).toBe(DIGITS);
    expect(await readTier(file.id)).toBe("main");
  });

  it("answers a file in the main storage as it is when asked to restore it", async () => {
    await setUp();
    const file = await save();

    expect(await restoreFile(test.ctx, file.id)).toEqual({ ok: true, value: file });
    expect(archive.objects().size).toBe(0);
  });

  it("refuses both moves when no archive storage is configured", async () => {
    test = await createTestFiles();
    const file = await save();

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_not_configured" });
    expect(await restoreFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_not_configured" });
  });

  it("answers files.not_found for an unknown, another owner's, deleted or expired file", async () => {
    await setUp();
    const file = await save();
    const expiring = await save({ ttlSeconds: 3600 });
    const deleted = await save();
    await deleteFile(test.ctx, deleted.id);
    test.clock.advance(2 * HOUR_MS);

    expect(await archiveFile(test.ctx, UNKNOWN_ID)).toEqual({ ok: false, error: "files.not_found" });
    expect(await archiveFile(test.ctx, "not-a-uuid")).toEqual({ ok: false, error: "files.not_found" });
    expect(await archiveFile(test.ctx, file.id, { ownerId: BOB })).toEqual({ ok: false, error: "files.not_found" });
    expect(await archiveFile(test.ctx, deleted.id)).toEqual({ ok: false, error: "files.not_found" });
    expect(await archiveFile(test.ctx, expiring.id)).toEqual({ ok: false, error: "files.not_found" });
    expect(await restoreFile(test.ctx, file.id, { ownerId: BOB })).toEqual({ ok: false, error: "files.not_found" });
    expect(archive.objects().size).toBe(0);
  });

  it("keeps the file in the main storage when the archive refuses the write", async () => {
    await setUp();
    const file = await save();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    archive.setFailing(true);

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    archive.setFailing(false);
    expect(await readTier(file.id)).toBe("main");
    expect(test.storage.objects().has(getStorageKey(file.id))).toBe(true);
    expect(archive.objects().size).toBe(0);
  });

  it("keeps the file in the main storage and drops a copy whose bytes differ", async () => {
    await setUp((memory) => wrapStorage(memory, { put: (body, key) => memory.put(corrupted(body), key) }));
    const file = await save();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    expect(await readTier(file.id)).toBe("main");
    expect(test.storage.objects().has(getStorageKey(file.id))).toBe(true);
    expect(archive.objects().size).toBe(0);
    expect(errors).toHaveBeenCalledWith(`@softure-ai/files: the copy of file ${file.id} does not match its size and SHA-256`);
  });

  it("drops a copy whose size differs, or that cannot be read back", async () => {
    let headSize = 3;
    let isReadable = true;
    await setUp((memory) =>
      wrapStorage(memory, {
        head: async (key) => ((await memory.head(key)) === null ? null : { size: headSize }),
        get: async (key, range) => (isReadable ? memory.get(key, range) : null),
      }),
    );
    const file = await save();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    headSize = DIGITS.length;
    isReadable = false;
    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    expect(archive.objects().size).toBe(0);
    expect(await readTier(file.id)).toBe("main");
  });

  it("refuses to move a file whose bytes are missing, and logs it", async () => {
    await setUp();
    const file = await save();
    await test.storage.delete(getStorageKey(file.id));
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    expect(errors).toHaveBeenCalledWith(`@softure-ai/files: file ${file.id} has a row but no bytes in its main storage`);
  });

  it("keeps an archived file in the archive when the restored copy differs or the read throws", async () => {
    let isBroken = false;
    archive = createMemoryStorage();
    test = await createTestFiles({
      files: { archive },
      wrapStorage: (memory) => wrapStorage(memory, { put: (body, key) => memory.put(isBroken ? corrupted(body) : body, key) }),
    });
    const file = await save();
    await archiveFile(test.ctx, file.id);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(archive, "get").mockRejectedValueOnce(new Error("network"));

    expect(await restoreFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    isBroken = true;
    expect(await restoreFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.archive_failed" });
    expect(await readTier(file.id)).toBe("archive");
    expect(test.storage.objects().size).toBe(0);
    expect(archive.objects().has(getStorageKey(file.id))).toBe(true);
    isBroken = false;
    expect(await restoreFile(test.ctx, file.id)).toEqual({ ok: true, value: file });
  });

  it("logs a leftover copy it cannot delete and still answers the move", async () => {
    await setUp();
    const file = await save();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(test.storage, "delete").mockRejectedValueOnce(new Error("busy"));

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: true, value: { ...file, tier: "archive" } });
    expect(errors).toHaveBeenCalledWith(`@softure-ai/files: deleting the main copy after the move to archive of file ${file.id} failed: Error`);
  });

  it("answers the move another call finished first and keeps the copy it names", async () => {
    let racer: (() => Promise<void>) | null = null;
    await setUp((memory) =>
      wrapStorage(memory, {
        put: async (body, key) => {
          await memory.put(body, key);
          await racer?.();
        },
      }),
    );
    const file = await save();
    racer = async () => {
      racer = null;
      await test.database.db.update(filesTable).set({ tier: "archive" }).where(eq(filesTable.id, file.id));
    };

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: true, value: { ...file, tier: "archive" } });
    expect(archive.objects().has(getStorageKey(file.id))).toBe(true);
  });

  it("removes its copy when the file is deleted during the move", async () => {
    let racer: (() => Promise<void>) | null = null;
    await setUp((memory) =>
      wrapStorage(memory, {
        put: async (body, key) => {
          await memory.put(body, key);
          await racer?.();
        },
      }),
    );
    const file = await save();
    racer = async () => {
      racer = null;
      await deleteFile(test.ctx, file.id);
    };

    expect(await archiveFile(test.ctx, file.id)).toEqual({ ok: false, error: "files.not_found" });
    expect(archive.objects().size).toBe(0);
  });

  it("counts only the main storage's files against the owner's quota", async () => {
    archive = createMemoryStorage();
    test = await createTestFiles({ files: { archive, quotaBytesPerOwner: 15 } });
    const file = await save();

    expect(await getOwnerUsage(test.ctx, ALICE)).toBe(10);
    await archiveFile(test.ctx, file.id);
    expect(await getOwnerUsage(test.ctx, ALICE)).toBe(0);
    expect((await save()).size).toBe(10);
  });

  it("deletes an archived file from the archive, by hand and by the prune", async () => {
    await setUp();
    const kept = await save();
    const expiring = await save({ ttlSeconds: 3600 });
    await archiveFile(test.ctx, kept.id);
    await archiveFile(test.ctx, expiring.id);

    expect(await deleteFile(test.ctx, kept.id)).toEqual({ ok: true, value: undefined });
    test.clock.advance(2 * HOUR_MS);
    const report = await pruneFiles(test.ctx);

    expect(report.deletedFiles).toBe(1);
    expect(archive.objects().size).toBe(0);
    expect(test.storage.objects().size).toBe(0);
  });

  it("keeps the row of an archived file when the archive storage is no longer configured", async () => {
    await setUp();
    const file = await save({ ttlSeconds: 3600 });
    await archiveFile(test.ctx, file.id);
    const withoutArchive = await createTestFiles();
    const saved = await saveFile(withoutArchive.ctx, { ownerId: ALICE, body: chunked(DIGITS), name: "digits.txt", ttlSeconds: 3600 });
    if (!saved.ok) throw new Error(saved.error);
    await withoutArchive.database.db.update(filesTable).set({ tier: "archive" }).where(eq(filesTable.id, saved.value.id));
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await openFile(withoutArchive.ctx, saved.value.id)).toEqual({ ok: false, error: "files.not_found" });
    expect((await serveStoredFile(withoutArchive.ctx, saved.value.id, new Request("https://app.example.com/f"), { ownerId: ALICE })).status).toBe(404);
    withoutArchive.clock.advance(2 * HOUR_MS);
    expect((await pruneFiles(withoutArchive.ctx)).failedFiles).toBe(1);
    expect(errors).toHaveBeenCalledWith(`@softure-ai/files: file ${saved.value.id} is archived but no archive storage is configured, pruneFiles retries`);
  });
});
