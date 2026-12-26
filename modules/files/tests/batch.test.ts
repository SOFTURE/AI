// findFiles and saveFiles (issue #2113): several files read in one statement and saved in one transaction, with the
// rules of findFile and saveFile, and statement counts that do not grow with the number of files.
import { randomUUID } from "node:crypto";
import { countStatements } from "@softure-ai/db/testing";
import { deleteFile, findFile, findFiles, MAX_FIND_FILES, MAX_SAVE_FILES, openFile, saveFile, saveFiles, type SaveFileInput } from "@softure-ai/files/server";
import { afterEach, describe, expect, it } from "vitest";
import { ALICE, BOB, chunked, closeTestFiles, createTestFiles, HOUR_MS, listRows, readText, sha256, type TestFiles } from "./support.js";

afterEach(closeTestFiles);

function input(text: string, name: string, extra: Partial<SaveFileInput> = {}): SaveFileInput {
  return { ownerId: ALICE, body: chunked(text), name, ...extra } as SaveFileInput;
}

async function saveText(test: TestFiles, text: string, name: string, ownerId = ALICE): Promise<string> {
  const saved = await saveFile(test.ctx, { ownerId, body: chunked(text), name });
  if (!saved.ok) throw new Error(`saving ${name} failed: ${saved.error}`);
  return saved.value.id;
}

describe("findFiles", () => {
  let test: TestFiles;

  it("answers the live files among the ids by id, as findFile does", async () => {
    test = await createTestFiles();
    const cut = await saveText(test, "cut", "cut.mp4");
    const cover = await saveText(test, "cover", "cover.png");
    const deleted = await saveText(test, "old", "old.mp4");
    await deleteFile(test.ctx, deleted);
    const expiring = await saveFile(test.ctx, { ownerId: ALICE, body: chunked("soon"), name: "soon.mp4", ttlSeconds: 60 });
    if (!expiring.ok) throw new Error("save failed");
    test.clock.advance(2 * HOUR_MS);

    const found = await findFiles(test.ctx, [cover, cut, deleted, expiring.value.id, randomUUID(), "not-a-uuid", cut]);

    expect([...found.keys()].sort()).toEqual([cover, cut].sort());
    expect(found.get(cut)).toEqual(await findFile(test.ctx, cut));
    expect(found.get(cover)).toEqual(await findFile(test.ctx, cover));
  });

  it("reads another owner's file as missing with the ownerId filter", async () => {
    test = await createTestFiles();
    const alices = await saveText(test, "a", "a.txt");
    const bobs = await saveText(test, "b", "b.txt", BOB);

    const found = await findFiles(test.ctx, [alices, bobs], { ownerId: ALICE });

    expect([...found.keys()]).toEqual([alices]);
  });

  it("sends one statement for any number of ids and none for no id", async () => {
    test = await createTestFiles();
    const ids = [await saveText(test, "a", "a.txt"), await saveText(test, "b", "b.txt"), await saveText(test, "c", "c.txt")];
    const many = [...ids, ...Array.from({ length: MAX_FIND_FILES - ids.length }, () => randomUUID())];

    expect(await countStatements(test.database, () => findFiles(test.ctx, ids))).toBe(1);
    expect(await countStatements(test.database, () => findFiles(test.ctx, many, { ownerId: ALICE }))).toBe(1);
    expect(await countStatements(test.database, () => findFiles(test.ctx, []))).toBe(0);
    expect(await countStatements(test.database, () => findFiles(test.ctx, ["not-a-uuid"]))).toBe(0);
  });

  it("refuses more than MAX_FIND_FILES ids", async () => {
    test = await createTestFiles();
    const ids = Array.from({ length: MAX_FIND_FILES + 1 }, () => randomUUID());

    await expect(findFiles(test.ctx, ids)).rejects.toThrow(
      new RangeError(`@softure-ai/files: findFiles reads at most ${String(MAX_FIND_FILES)} ids, got ${String(MAX_FIND_FILES + 1)}`),
    );
  });
});

describe("saveFiles", () => {
  let test: TestFiles;

  it("stores every file and answers them in the order given", async () => {
    test = await createTestFiles();

    const saved = await saveFiles(test.ctx, [
      input("film", "film.mp4", { contentType: "video/mp4", kind: "output" }),
      input("cover", "cover.png", { contentType: "image/png", kind: "output" }),
      input("light", "light.mp4", { contentType: "video/mp4", kind: "preview", ttlSeconds: 60 }),
    ]);

    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value.map((file) => [file.name, file.kind, file.size, file.sha256, file.contentType])).toEqual([
      ["film.mp4", "output", 4, sha256("film"), "video/mp4"],
      ["cover.png", "output", 5, sha256("cover"), "image/png"],
      ["light.mp4", "preview", 5, sha256("light"), "video/mp4"],
    ]);
    expect(saved.value[2]?.expiresAt).toEqual(new Date(test.clock.now().getTime() + 60_000));
    for (const file of saved.value) {
      expect(await findFile(test.ctx, file.id)).toEqual(file);
    }
    const opened = await openFile(test.ctx, saved.value[1]?.id ?? "");
    expect(opened.ok && (await readText(opened.value.body))).toBe("cover");
    expect(test.storage.objects().size).toBe(3);
  });

  it("answers an empty list with no statement", async () => {
    test = await createTestFiles({ files: { quotaBytesPerOwner: 100, dedupe: true } });

    let result: unknown;
    const count = await countStatements(test.database, async () => {
      result = await saveFiles(test.ctx, []);
    });

    expect(result).toEqual({ ok: true, value: [] });
    expect(count).toBe(0);
  });

  it("refuses the whole batch when one input is invalid, before writing anything", async () => {
    test = await createTestFiles();

    expect(await saveFiles(test.ctx, [input("a", "a.txt"), input("b", "b.txt", { kind: "Not A Kind" })])).toEqual({
      ok: false,
      error: "files.invalid_input",
    });
    expect(await listRows(test.database)).toEqual([]);
    expect(test.storage.objects().size).toBe(0);
  });

  it("refuses files of several owners", async () => {
    test = await createTestFiles();

    expect(await saveFiles(test.ctx, [input("a", "a.txt"), input("b", "b.txt", { ownerId: BOB })])).toEqual({
      ok: false,
      error: "files.invalid_input",
    });
    expect(await listRows(test.database)).toEqual([]);
  });

  it("refuses more than MAX_SAVE_FILES files", async () => {
    test = await createTestFiles();
    const inputs = Array.from({ length: MAX_SAVE_FILES + 1 }, (_, index) => input("x", `${String(index)}.txt`));

    await expect(saveFiles(test.ctx, inputs)).rejects.toThrow(
      new RangeError(`@softure-ai/files: saveFiles saves at most ${String(MAX_SAVE_FILES)} files, got ${String(MAX_SAVE_FILES + 1)}`),
    );
    expect(test.storage.objects().size).toBe(0);
  });

  it("refuses the batch when one file is over maxFileBytes and keeps none of them", async () => {
    test = await createTestFiles({ files: { maxFileBytes: 5 } });

    expect(await saveFiles(test.ctx, [input("small", "a.txt"), input("too large", "b.txt")])).toEqual({ ok: false, error: "files.too_large" });
    expect(await listRows(test.database)).toEqual([]);
    expect(test.storage.objects().size).toBe(0);
  });

  it("checks the quota against the batch's total, keeping none when the total passes it", async () => {
    test = await createTestFiles({ files: { quotaBytesPerOwner: 10 } });
    await saveText(test, "1234", "kept.txt");

    expect(await saveFiles(test.ctx, [input("123", "a.txt"), input("1234", "b.txt")])).toEqual({ ok: false, error: "files.quota_exceeded" });
    expect(await listRows(test.database)).toEqual(["kept.txt file 4"]);
    expect(test.storage.objects().size).toBe(1);

    const fits = await saveFiles(test.ctx, [input("123", "a.txt"), input("123", "b.txt")]);
    expect(fits.ok && fits.value.map((file) => file.name)).toEqual(["a.txt", "b.txt"]);
  });

  it("answers stored and in-batch copies of the same content with one row when dedupe is on", async () => {
    test = await createTestFiles({ files: { dedupe: true } });
    const stored = await saveText(test, "film", "first.mp4");

    const saved = await saveFiles(test.ctx, [input("film", "again.mp4"), input("cover", "cover.png"), input("cover", "cover-copy.png")]);

    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value[0]?.id).toBe(stored);
    expect(saved.value[0]?.name).toBe("first.mp4");
    expect(saved.value[2]).toEqual(saved.value[1]);
    expect(await listRows(test.database)).toEqual(["cover.png file 5", "first.mp4 file 4"]);
    expect(test.storage.objects().size).toBe(2);
  });

  it("counts an in-batch copy once against the quota when dedupe is on", async () => {
    test = await createTestFiles({ files: { dedupe: true, quotaBytesPerOwner: 8 } });

    const saved = await saveFiles(test.ctx, [input("12345", "a.txt"), input("12345", "b.txt")]);

    expect(saved.ok && saved.value.map((file) => file.name)).toEqual(["a.txt", "a.txt"]);
  });

  it("keeps every copy when dedupe is off", async () => {
    test = await createTestFiles();

    const saved = await saveFiles(test.ctx, [input("same", "a.txt"), input("same", "b.txt")]);

    expect(saved.ok && new Set(saved.value.map((file) => file.id)).size).toBe(2);
    expect(test.storage.objects().size).toBe(2);
  });

  it("refuses the batch under the free-space floor, writing nothing", async () => {
    test = await createTestFiles({ files: { health: { minFreeBytes: 1000 } } });
    test.storage.setCheck({ isWritable: true, freeBytes: 999 });

    expect(await saveFiles(test.ctx, [input("a", "a.txt")])).toEqual({ ok: false, error: "files.storage_full" });
    expect(test.storage.objects().size).toBe(0);
  });

  it("lets a body that fails half way propagate and keeps none of the batch", async () => {
    test = await createTestFiles();
    async function* failing(): AsyncGenerator<Uint8Array> {
      yield Buffer.from("half");
      await Promise.resolve();
      throw new Error("the renderer crashed");
    }

    await expect(saveFiles(test.ctx, [input("first", "a.txt"), { ownerId: ALICE, body: failing(), name: "b.txt" }])).rejects.toThrow(
      "the renderer crashed",
    );
    expect(await listRows(test.database)).toEqual([]);
    expect(test.storage.objects().size).toBe(0);
  });

  it("keeps no blob when the insert fails", async () => {
    test = await createTestFiles();
    await test.database.client.exec("ALTER TABLE files.files ADD CONSTRAINT batch_test_no_b CHECK (original_name <> 'b.txt')");

    await expect(saveFiles(test.ctx, [input("a", "a.txt"), input("b", "b.txt")])).rejects.toThrow();
    expect(await listRows(test.database)).toEqual([]);
    expect(test.storage.objects().size).toBe(0);
  });

  it("sends a fixed number of statements whatever the number of files", async () => {
    test = await createTestFiles();
    const plain = async (count: number): Promise<number> =>
      countStatements(test.database, () => saveFiles(test.ctx, Array.from({ length: count }, (_, index) => input(`plain ${String(index)}`, `${String(index)}.txt`))));
    expect([await plain(1), await plain(3), await plain(20)]).toEqual([2, 2, 2]);

    test = await createTestFiles({ files: { quotaBytesPerOwner: 1_000_000, dedupe: true } });
    const guarded = async (count: number): Promise<number> =>
      countStatements(test.database, () => saveFiles(test.ctx, Array.from({ length: count }, (_, index) => input(`guarded ${String(index)}`, `${String(index)}.txt`))));
    expect([await guarded(1), await guarded(3), await guarded(MAX_SAVE_FILES)]).toEqual([5, 5, 5]);
  });
});
