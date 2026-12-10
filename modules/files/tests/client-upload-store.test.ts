// The upload store on a fake IndexedDB: files and sessions round trip with their name, type and date, the list is
// oldest first, sessions change beside the file without writing its record again (a file being sent stays readable in
// Safari), a version-1 database is upgraded with what it holds, and every failure (no IndexedDB, a refused open, a refused write, a record of
// another shape) is answered as a value, never thrown.
import { createUploadStore, UPLOAD_SESSION_STORE_NAME, UPLOAD_STORE_NAME, type StoredUpload, type UploadStore } from "@softure-ai/files/client";
import { IDBDatabase, IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Session {
  readonly uploadId: string;
  readonly uploadUrl: string;
}

const SESSION: Session = { uploadId: "u-1", uploadUrl: "https://app.test/u/u-1/sig" };

function makeFile(name: string, content: string, lastModified = 1_700_000_000_000): File {
  return new File([content], name, { type: "video/quicktime", lastModified });
}

function makeUpload(id: string, addedAt: number, file = makeFile(`${id}.mov`, `bytes of ${id}`)): StoredUpload<Session> {
  return { id, file, session: null, addedAt };
}

describe("createUploadStore", () => {
  let factory: IDBFactory;
  let store: UploadStore<Session>;
  let warnings: unknown[][];

  beforeEach(() => {
    factory = new IDBFactory();
    store = createUploadStore<Session>({ database: "test-uploads", indexedDB: factory });
    warnings = [];
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warnings.push(args);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers an empty list before anything is stored", async () => {
    expect(await store.list()).toEqual([]);
  });

  it("gives a stored file back with its bytes, name, type and date", async () => {
    expect(await store.save(makeUpload("a", 10, makeFile("IMG_1908.mov", "clip bytes", 1_765_000_000_000)))).toBe(true);

    const [stored] = await store.list();

    expect(stored?.id).toBe("a");
    expect(stored?.addedAt).toBe(10);
    expect(stored?.session).toBeNull();
    expect(stored?.file).toBeInstanceOf(File);
    expect(stored?.file.name).toBe("IMG_1908.mov");
    expect(stored?.file.type).toBe("video/quicktime");
    expect(stored?.file.lastModified).toBe(1_765_000_000_000);
    expect(stored?.file.size).toBe(10);
    expect(await stored?.file.text()).toBe("clip bytes");
  });

  it("lists the uploads oldest first, whatever order they were saved in, ties by id", async () => {
    await store.save(makeUpload("c", 30));
    await store.save(makeUpload("b", 10));
    await store.save(makeUpload("a", 20));
    await store.save(makeUpload("d", 10));

    expect((await store.list()).map((upload) => upload.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("replaces an upload saved again under the same id", async () => {
    await store.save(makeUpload("a", 10, makeFile("first.mov", "one")));
    await store.save({ ...makeUpload("a", 10, makeFile("second.mov", "two")), session: SESSION });

    const listed = await store.list();

    expect(listed).toHaveLength(1);
    expect(listed[0]?.file.name).toBe("second.mov");
    expect(listed[0]?.session).toEqual(SESSION);
  });

  it("sets the session of a stored upload and keeps its file", async () => {
    await store.save(makeUpload("a", 10, makeFile("a.mov", "kept bytes")));

    expect(await store.setSession("a", SESSION)).toBe(true);

    const [stored] = await store.list();
    expect(stored?.session).toEqual(SESSION);
    expect(await stored?.file.text()).toBe("kept bytes");
  });

  it("sets a session without reading or writing the file's record again, so a file being sent stays readable", async () => {
    await store.save(makeUpload("a", 10, makeFile("a.mov", "sent bytes")));
    const [sending] = await store.list();
    const touched: string[] = [];
    for (const method of ["put", "add", "get", "getAll", "openCursor", "delete"] as const) {
      const real = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, method)?.value as (...args: unknown[]) => unknown;
      vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (this: IDBObjectStore, ...args: unknown[]) {
        touched.push(`${this.name}.${method}`);
        return real.apply(this, args);
      } as never);
    }

    expect(await store.setSession("a", SESSION)).toBe(true);
    expect(await store.setSession("a", null)).toBe(true);
    expect(await store.setSession("missing", SESSION)).toBe(false);

    expect(touched).toEqual([`${UPLOAD_SESSION_STORE_NAME}.put`, `${UPLOAD_SESSION_STORE_NAME}.put`]);
    vi.restoreAllMocks();
    expect(await sending?.file.text()).toBe("sent bytes");
    expect((await store.list())[0]?.session).toBeNull();
  });

  it("starts a file saved again under the same id without the session the earlier one had", async () => {
    await store.save(makeUpload("a", 10, makeFile("first.mov", "one")));
    await store.setSession("a", SESSION);

    await store.save(makeUpload("a", 10, makeFile("second.mov", "two")));

    expect((await store.list()).map((upload) => [upload.file.name, upload.session])).toEqual([["second.mov", null]]);
  });

  it("drops the session with its upload, on remove and on clear", async () => {
    await store.save({ ...makeUpload("a", 10), session: SESSION });
    await store.save({ ...makeUpload("b", 20), session: SESSION });

    await store.remove("a");
    expect(await countRaw(factory, UPLOAD_SESSION_STORE_NAME)).toBe(1);
    await store.clear();
    expect(await countRaw(factory, UPLOAD_SESSION_STORE_NAME)).toBe(0);
  });

  it("upgrades a version-1 database, keeping its uploads and the sessions stored inside their records", async () => {
    const old = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const open = old.open("old-uploads", 1);
      open.onupgradeneeded = () => {
        const files = open.result.createObjectStore(UPLOAD_STORE_NAME, { keyPath: "id" });
        files.put({ id: "a", blob: new Blob(["old bytes"]), name: "a.mov", type: "video/quicktime", lastModified: 5, session: SESSION, addedAt: 10 });
        files.put({ id: "b", blob: new Blob(["b"]), name: "b.mov", type: "video/quicktime", lastModified: 5, session: null, addedAt: 20 });
      };
      open.onsuccess = () => {
        open.result.close();
        resolve();
      };
      open.onerror = () => reject(new Error("setup: opening version 1 failed"));
    });
    const upgraded = createUploadStore<Session>({ database: "old-uploads", indexedDB: old });

    const listed = await upgraded.list();
    expect(listed.map((upload) => [upload.id, upload.session])).toEqual([["a", SESSION], ["b", null]]);
    expect(await listed[0]?.file.text()).toBe("old bytes");

    expect(await upgraded.setSession("a", null)).toBe(true);
    expect(await upgraded.setSession("b", SESSION)).toBe(true);
    expect((await upgraded.list()).map((upload) => [upload.id, upload.session])).toEqual([["a", null], ["b", SESSION]]);
  });

  it("clears a session back to null", async () => {
    await store.save({ ...makeUpload("a", 10), session: SESSION });

    expect(await store.setSession("a", null)).toBe(true);

    expect((await store.list())[0]?.session).toBeNull();
  });

  it("answers false when the session's upload is not stored, and stores nothing", async () => {
    expect(await store.setSession("missing", SESSION)).toBe(false);
    expect(await store.list()).toEqual([]);
  });

  it("removes one upload and keeps the others", async () => {
    await store.save(makeUpload("a", 10));
    await store.save(makeUpload("b", 20));

    expect(await store.remove("a")).toBe(true);

    expect((await store.list()).map((upload) => upload.id)).toEqual(["b"]);
  });

  it("treats removing an unknown id as done", async () => {
    expect(await store.remove("missing")).toBe(true);
  });

  it("clears every upload", async () => {
    await store.save(makeUpload("a", 10));
    await store.save(makeUpload("b", 20));

    expect(await store.clear()).toBe(true);

    expect(await store.list()).toEqual([]);
  });

  it("reads what another store of the same database saved, as a reloaded page does", async () => {
    await store.save({ ...makeUpload("a", 10), session: SESSION });

    const reopened = createUploadStore<Session>({ database: "test-uploads", indexedDB: factory });

    expect((await reopened.list()).map((upload) => [upload.id, upload.session])).toEqual([["a", SESSION]]);
  });

  it("keeps databases of different names apart", async () => {
    await store.save(makeUpload("a", 10));

    const other = createUploadStore<Session>({ database: "other-uploads", indexedDB: factory });

    expect(await other.list()).toEqual([]);
  });

  it("skips records of another shape instead of failing the whole list", async () => {
    await store.save(makeUpload("a", 10));
    await new Promise<void>((resolve, reject) => {
      const open = factory.open("test-uploads");
      open.onsuccess = () => {
        const transaction = open.result.transaction(UPLOAD_STORE_NAME, "readwrite");
        transaction.objectStore(UPLOAD_STORE_NAME).put({ id: "broken", name: 7 });
        transaction.objectStore(UPLOAD_STORE_NAME).put({ id: "no-session", blob: new Blob(["x"]), name: "x", type: "", lastModified: 1, addedAt: 1 });
        transaction.oncomplete = () => {
          open.result.close();
          resolve();
        };
        transaction.onerror = () => reject(new Error("setup: writing the odd records failed"));
      };
      open.onerror = () => reject(new Error("setup: opening the database failed"));
    });

    expect((await store.list()).map((upload) => upload.id)).toEqual(["a"]);
    // The record is there, so its session is kept (its file's record is never read); it still never lists.
    expect(await store.setSession("broken", SESSION)).toBe(true);
    expect((await store.list()).map((upload) => upload.id)).toEqual(["a"]);
  });

  it("refuses an empty database name", () => {
    expect(() => createUploadStore({ database: " ", indexedDB: factory })).toThrow("createUploadStore: database must not be empty");
  });

  describe("without IndexedDB", () => {
    it("answers false and an empty list, and warns once per call", async () => {
      const off = createUploadStore<Session>({ database: "test-uploads", indexedDB: null });

      expect(await off.save(makeUpload("a", 10))).toBe(false);
      expect(await off.setSession("a", SESSION)).toBe(false);
      expect(await off.remove("a")).toBe(false);
      expect(await off.clear()).toBe(false);
      expect(await off.list()).toEqual([]);
      expect(warnings.map((args) => args[0])).toEqual([
        "@softure-ai/files: storing an upload failed; the upload list goes on without it",
        "@softure-ai/files: storing an upload's session failed; the upload list goes on without it",
        "@softure-ai/files: removing a stored upload failed; the upload list goes on without it",
        "@softure-ai/files: clearing the stored uploads failed; the upload list goes on without it",
        "@softure-ai/files: reading the stored uploads failed; the upload list goes on without it",
      ]);
    });

    it("uses the global indexedDB when none is handed, and none at all when the global is missing", async () => {
      vi.stubGlobal("indexedDB", factory);
      const fromGlobal = createUploadStore<Session>({ database: "global-uploads" });
      expect(await fromGlobal.save(makeUpload("a", 10))).toBe(true);
      expect((await fromGlobal.list()).map((upload) => upload.id)).toEqual(["a"]);
      vi.unstubAllGlobals();

      const noGlobal = createUploadStore<Session>({ database: "global-uploads" });
      expect(await noGlobal.list()).toEqual([]);
    });
  });

  it("answers false when the database refuses to open, and opens again on the next call", async () => {
    const real = new IDBFactory();
    let refusals = 2;
    const failing = {
      open(name: string, version?: number): IDBOpenDBRequest {
        if (refusals === 0) return real.open(name, version);
        refusals -= 1;
        // The first refusal comes without an error object, the second with the browser's.
        const error = refusals === 1 ? null : new DOMException("blocked", "UnknownError");
        const request = { error } as unknown as IDBOpenDBRequest;
        queueMicrotask(() => {
          request.onerror?.call(request, new Event("error"));
        });
        return request;
      },
    } as unknown as IDBFactory;
    const flaky = createUploadStore<Session>({ database: "flaky-uploads", indexedDB: failing });

    expect(await flaky.save(makeUpload("a", 10))).toBe(false);
    expect(await flaky.save(makeUpload("a", 10))).toBe(false);
    expect(await flaky.save(makeUpload("a", 10))).toBe(true);
    expect((await flaky.list()).map((upload) => upload.id)).toEqual(["a"]);
  });

  it("answers false when a write is refused (a full quota), and keeps what was stored", async () => {
    await store.save(makeUpload("a", 10));
    const database = await new Promise<IDBDatabase>((resolve) => {
      const open = factory.open("test-uploads");
      open.onsuccess = () => resolve(open.result);
    });
    type Transaction = (this: IDBDatabase, names: string | Iterable<string>, mode?: IDBTransactionMode) => IDBTransaction;
    const realTransaction = Object.getOwnPropertyDescriptor(IDBDatabase.prototype, "transaction")?.value as Transaction;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, names: string | Iterable<string>, mode?: IDBTransactionMode) {
      const transaction = realTransaction.call(this, names, mode);
      // A full quota aborts the write's transaction.
      if (mode === "readwrite") queueMicrotask(() => transaction.abort());
      return transaction;
    });

    expect(await store.save(makeUpload("b", 20))).toBe(false);
    expect(await store.setSession("a", SESSION)).toBe(false);
    vi.restoreAllMocks();
    database.close();

    const listed = await store.list();
    expect(listed.map((upload) => [upload.id, upload.session])).toEqual([["a", null]]);
  });

  it("lets another tab delete the database and opens it again afterwards", async () => {
    await store.save(makeUpload("a", 10));

    await new Promise<void>((resolve, reject) => {
      const deletion = factory.deleteDatabase("test-uploads");
      deletion.onsuccess = () => resolve();
      deletion.onerror = () => reject(new Error("setup: deleting the database failed"));
    });

    expect(await store.list()).toEqual([]);
    expect(await store.save(makeUpload("b", 20))).toBe(true);
    expect((await store.list()).map((upload) => upload.id)).toEqual(["b"]);
  });
});

function countRaw(factory: IDBFactory, storeName: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const open = factory.open("test-uploads");
    open.onsuccess = () => {
      const request = open.result.transaction(storeName, "readonly").objectStore(storeName).count();
      request.onsuccess = () => {
        open.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(new Error("countRaw: count failed"));
    };
    open.onerror = () => reject(new Error("countRaw: open failed"));
  });
}
