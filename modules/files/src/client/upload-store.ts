// Keeps the files of an upload list and their sessions in IndexedDB, so a page that was reloaded or killed (a phone
// that put the installed app away) resumes the list without the user picking the files again. It never throws: a
// browser without IndexedDB, a full quota or a broken database answers `false` or an empty list, and the upload runs
// on without persistence. Browser globals are read only when a method runs, so this file is safe to import anywhere.

/** One stored upload: the file, the app's session for it once opened (null before), and when it was added. */
export interface StoredUpload<TSession = unknown> {
  readonly id: string;
  readonly file: File;
  readonly session: TSession | null;
  /** Milliseconds since the epoch; `list` answers the oldest first. */
  readonly addedAt: number;
}

export interface UploadStoreOptions {
  /** The IndexedDB database's name; register it for `clearDeviceData` (`@softure-ai/pwa`) so sign-out clears it. */
  readonly database: string;
  /** The browser's `indexedDB` by default; a test hands a fake. `null` turns persistence off. */
  readonly indexedDB?: IDBFactory | null;
}

export interface UploadStore<TSession = unknown> {
  /** Stores (or replaces) an upload; `false` when the browser refused it (no IndexedDB, quota, a broken database). */
  save(upload: StoredUpload<TSession>): Promise<boolean>;
  /** Sets the session of a stored upload; `false` when it is not stored or the write failed. */
  setSession(id: string, session: TSession | null): Promise<boolean>;
  /** Every stored upload, oldest first; records it cannot read are skipped, and a failure answers `[]`. */
  list(): Promise<StoredUpload<TSession>[]>;
  /** Drops an upload (its file goes with it); `false` when the write failed. An unknown id is not a failure. */
  remove(id: string): Promise<boolean>;
  /** Drops every upload; `false` when the write failed. */
  clear(): Promise<boolean>;
}

/** The object store inside the database. */
export const UPLOAD_STORE_NAME = "uploads";

interface UploadRecord {
  readonly id: string;
  readonly blob: Blob;
  readonly name: string;
  readonly type: string;
  readonly lastModified: number;
  readonly session: unknown;
  readonly addedAt: number;
}

function toRecord<TSession>(upload: StoredUpload<TSession>): UploadRecord {
  // The blob with its name beside it: structured clone of a `File` keeps the name in browsers but not in every engine.
  return {
    id: upload.id,
    blob: upload.file,
    name: upload.file.name,
    type: upload.file.type,
    lastModified: upload.file.lastModified,
    session: upload.session,
    addedAt: upload.addedAt,
  };
}

function isUploadRecord(value: unknown): value is UploadRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    record.blob instanceof Blob &&
    typeof record.name === "string" &&
    typeof record.type === "string" &&
    typeof record.lastModified === "number" &&
    typeof record.addedAt === "number" &&
    "session" in record
  );
}

function fromRecord<TSession>(record: UploadRecord): StoredUpload<TSession> {
  return {
    id: record.id,
    file: new File([record.blob], record.name, { type: record.type, lastModified: record.lastModified }),
    session: record.session as TSession | null,
    addedAt: record.addedAt,
  };
}

function warn(operation: string, error: unknown): void {
  console.warn(`@softure-ai/files: ${operation} failed; the upload list goes on without it`, error);
}

function resolveRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function finishTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

/** Creates the store of `database`; the database opens on the first call and stays open. */
export function createUploadStore<TSession = unknown>(options: UploadStoreOptions): UploadStore<TSession> {
  if (options.database.trim() === "") throw new Error("createUploadStore: database must not be empty");
  let opening: Promise<IDBDatabase> | null = null;

  function getFactory(): IDBFactory | null {
    if (options.indexedDB !== undefined) return options.indexedDB;
    return typeof indexedDB === "undefined" ? null : indexedDB;
  }

  function openDatabase(): Promise<IDBDatabase> {
    if (opening !== null) return opening;
    const factory = getFactory();
    if (factory === null) return Promise.reject(new Error("IndexedDB is not available"));
    const request = factory.open(options.database, 1);
    // Version 1 is the only one: an upgrade always starts from an empty database.
    request.onupgradeneeded = () => {
      request.result.createObjectStore(UPLOAD_STORE_NAME, { keyPath: "id" });
    };
    opening = resolveRequest(request).then((database) => {
      // Another tab upgrading or `clearDeviceData` deleting the database: let it, and open again next time.
      database.onversionchange = () => {
        database.close();
        opening = null;
      };
      return database;
    });
    // A failed open is tried again on the next call.
    opening.catch(() => {
      opening = null;
    });
    return opening;
  }

  async function write(operation: string, change: (store: IDBObjectStore) => void): Promise<boolean> {
    try {
      const database = await openDatabase();
      const transaction = database.transaction(UPLOAD_STORE_NAME, "readwrite");
      change(transaction.objectStore(UPLOAD_STORE_NAME));
      await finishTransaction(transaction);
      return true;
    } catch (error) {
      warn(operation, error);
      return false;
    }
  }

  async function readAll(): Promise<unknown[]> {
    const database = await openDatabase();
    const transaction = database.transaction(UPLOAD_STORE_NAME, "readonly");
    return resolveRequest(transaction.objectStore(UPLOAD_STORE_NAME).getAll());
  }

  return {
    save: (upload) => write("storing an upload", (store) => store.put(toRecord(upload))),

    async setSession(id, session) {
      try {
        const database = await openDatabase();
        const transaction = database.transaction(UPLOAD_STORE_NAME, "readwrite");
        const store = transaction.objectStore(UPLOAD_STORE_NAME);
        const finished = finishTransaction(transaction);
        let isStored = false;
        const lookup = store.get(id);
        // The put goes in the read's own callback, while the transaction is still active.
        lookup.onsuccess = () => {
          const found: unknown = lookup.result;
          if (!isUploadRecord(found)) return;
          isStored = true;
          store.put({ ...found, session });
        };
        await finished;
        return isStored;
      } catch (error) {
        warn("storing an upload's session", error);
        return false;
      }
    },

    async list() {
      try {
        const records = await readAll();
        return records
          .filter(isUploadRecord)
          .sort((left, right) => left.addedAt - right.addedAt || left.id.localeCompare(right.id))
          .map((record) => fromRecord<TSession>(record));
      } catch (error) {
        warn("reading the stored uploads", error);
        return [];
      }
    },

    remove: (id) => write("removing a stored upload", (store) => store.delete(id)),

    clear: () => write("clearing the stored uploads", (store) => store.clear()),
  };
}
