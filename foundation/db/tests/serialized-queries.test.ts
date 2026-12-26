import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabase, serializeClientQueries, serializePoolQueries, type DatabaseHandle } from "@softure-ai/db";
import { QUERY_OVERLAP_WARNING, watchQueryOverlaps, type QueryOverlapWatch } from "@softure-ai/db/testing";
import { POSTGRES_ADMIN_URL, createPostgresDatabaseUrl } from "./support/postgres.js";

interface PendingCall {
  readonly args: readonly unknown[];
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

interface FakeClient {
  query: (...args: unknown[]) => unknown;
  readonly started: PendingCall[];
}

/** A client whose promise-form calls settle only when the test says so; other forms answer at once. */
function createFakeClient(): FakeClient {
  const started: PendingCall[] = [];
  return {
    started,
    query(...args: unknown[]): unknown {
      const isCallbackForm = args.some((arg) => typeof arg === "function");
      const config = args[0];
      const isSubmittable = typeof config === "object" && config !== null && "submit" in config;
      if (isCallbackForm || isSubmittable) {
        started.push({ args, resolve: () => undefined, reject: () => undefined });
        return undefined;
      }
      return new Promise((resolve, reject) => {
        started.push({ args, resolve, reject });
      });
    },
  };
}

async function settleMicrotasks(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await Promise.resolve();
}

describe("serializeClientQueries", () => {
  it("calls an idle client straight through, in the same tick", () => {
    const client = serializeClientQueries(createFakeClient());

    void client.query("select 1");

    expect(client.started.map((call) => call.args[0])).toEqual(["select 1"]);
  });

  it("starts a promise-form call only after the previous one settled, in the order asked", async () => {
    const client = serializeClientQueries(createFakeClient());

    const first = client.query("first") as Promise<unknown>;
    const second = client.query("second") as Promise<unknown>;
    const third = client.query("third") as Promise<unknown>;
    await settleMicrotasks();
    expect(client.started.map((call) => call.args[0])).toEqual(["first"]);

    client.started[0]?.resolve("one");
    await settleMicrotasks();
    expect(client.started.map((call) => call.args[0])).toEqual(["first", "second"]);

    client.started[1]?.resolve("two");
    await settleMicrotasks();
    client.started[2]?.resolve("three");

    expect(await Promise.all([first, second, third])).toEqual(["one", "two", "three"]);
  });

  it("starts the next call after a rejected one and keeps the rejection for its caller", async () => {
    const client = serializeClientQueries(createFakeClient());

    const failing = client.query("failing") as Promise<unknown>;
    const next = client.query("next") as Promise<unknown>;
    client.started[0]?.reject(new Error("syntax error"));
    await expect(failing).rejects.toThrow("syntax error");
    await settleMicrotasks();
    client.started[1]?.resolve("ok");

    expect(await next).toBe("ok");
  });

  it("passes the callback form and submittables through even while a call is running", () => {
    const client = serializeClientQueries(createFakeClient());
    const submittable = { submit: () => undefined };

    void client.query("running");
    client.query("with callback", [], () => undefined);
    client.query({ text: "config callback", callback: () => undefined });
    client.query(submittable);

    expect(client.started.map((call) => call.args[0])).toEqual([
      "running",
      "with callback",
      { text: "config callback", callback: expect.any(Function) as unknown },
      submittable,
    ]);
  });

  it("wraps a client once when it is serialized again", async () => {
    const client = serializeClientQueries(serializeClientQueries(createFakeClient()));

    void client.query("first");
    void client.query("second");
    client.started[0]?.resolve(undefined);
    await settleMicrotasks();

    expect(client.started.map((call) => call.args[0])).toEqual(["first", "second"]);
  });
});

describe("watchQueryOverlaps", () => {
  it("counts promise-form calls made while the same client is still busy, and restores the prototype on stop", async () => {
    class Client {
      query(text: string): Promise<string> {
        return Promise.resolve(text);
      }
    }
    const original = Object.getOwnPropertyDescriptor(Client.prototype, "query")?.value as unknown;
    const watch = watchQueryOverlaps(Client);
    const first = new Client();
    const second = new Client();

    await Promise.all([first.query("a"), first.query("b"), first.query("c"), second.query("d")]);
    await first.query("after");
    watch.stop();

    expect(watch.overlaps).toBe(2);
    expect(Object.getOwnPropertyDescriptor(Client.prototype, "query")?.value).toBe(original);
  });
});

describe.runIf(POSTGRES_ADMIN_URL !== undefined)("one statement at a time per connection (Postgres)", () => {
  const cleanups: (() => Promise<void>)[] = [];
  let watch: QueryOverlapWatch | undefined;

  afterEach(async () => {
    watch?.stop();
    watch = undefined;
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  async function openDatabase(): Promise<DatabaseHandle & { kind: "postgres" }> {
    const { url, drop } = await createPostgresDatabaseUrl();
    cleanups.push(drop);
    const handle = await createDatabase(url, { max: 4 });
    cleanups.push(() => handle.close());
    if (handle.kind !== "postgres") throw new Error("openDatabase: expected a postgres handle");
    return handle;
  }

  const parallelReads = (count: number) =>
    Array.from({ length: count }, (_, index) => sql`select ${index}::int as n, pg_sleep(0.01)::text as slept`);

  it("runs Promise.all inside a transaction with no overlapping call and the same results", async () => {
    const handle = await openDatabase();
    watch = watchQueryOverlaps(pg.Client);

    const numbers = await handle.db.transaction(async (tx) => {
      const results = await Promise.all(parallelReads(5).map((query) => tx.execute<{ n: number }>(query)));
      return results.map((result) => result.rows[0]?.n);
    });

    expect(numbers).toEqual([0, 1, 2, 3, 4]);
    expect(watch.overlaps).toBe(0);
    expect(watch.warnings).toEqual([]);
  });

  it("serializes a client the app takes itself with pool.connect()", async () => {
    const handle = await openDatabase();
    watch = watchQueryOverlaps(pg.Client);
    const client = await handle.pool.connect();
    try {
      const db = drizzle({ client });
      await Promise.all(parallelReads(4).map((query) => db.execute(query)));
    } finally {
      client.release();
    }

    expect(watch.overlaps).toBe(0);
  });

  it("keeps parallel reads on the pool spread over several connections", async () => {
    const handle = await openDatabase();

    const results = await Promise.all(
      Array.from({ length: 3 }, () => handle.db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid, pg_sleep(0.2)::text`)),
    );

    expect(new Set(results.map((result) => result.rows[0]?.pid)).size).toBe(3);
  });

  it("serializes every client of an app pool passed to serializePoolQueries, where a bare pool overlaps and warns", async () => {
    const { url, drop } = await createPostgresDatabaseUrl();
    cleanups.push(drop);
    const bare = new pg.Pool({ connectionString: url, max: 2 });
    const serialized = serializePoolQueries(new pg.Pool({ connectionString: url, max: 2 }));
    cleanups.push(() => bare.end(), () => serialized.end());

    watch = watchQueryOverlaps(pg.Client);
    await drizzle({ client: bare }).transaction(async (tx) => {
      await Promise.all(parallelReads(3).map((query) => tx.execute(query)));
    });
    const bareOverlaps = watch.overlaps;
    const bareWarnings = [...watch.warnings];
    await drizzle({ client: serialized }).transaction(async (tx) => {
      await Promise.all(parallelReads(3).map((query) => tx.execute(query)));
    });

    expect(bareOverlaps).toBe(2);
    expect(bareWarnings).toEqual([expect.stringContaining(QUERY_OVERLAP_WARNING) as unknown]);
    expect(watch.overlaps).toBe(bareOverlaps);
  });
});

describe("serializeClientQueries on a client built by hand", () => {
  it.runIf(POSTGRES_ADMIN_URL !== undefined)("orders the statements of one pg.Client", async () => {
    const { url, drop } = await createPostgresDatabaseUrl();
    const client = serializeClientQueries(new pg.Client({ connectionString: url }));
    await client.connect();
    const watch = watchQueryOverlaps(pg.Client);
    try {
      const results = await Promise.all([1, 2, 3].map((n) => client.query<{ n: number }>("select $1::int as n", [n])));

      expect(results.map((result) => result.rows[0]?.n)).toEqual([1, 2, 3]);
      expect(watch.overlaps).toBe(0);
    } finally {
      watch.stop();
      await client.end();
      await drop();
    }
  });
});
