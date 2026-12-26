// One statement at a time per connection (issue #2088). A pg client that is asked for a second query while one is
// running queues it today and prints a deprecation; pg 9 refuses it. Reads written for the pool start several
// statements at once (`Promise.all`), and the same reads run inside `db.transaction(...)` or on a client from
// `pool.connect()`, where every statement goes to one client. The pool this package builds therefore gives each client
// a `query` that starts a promise-form call only when the previous one on that client has settled, as the driver
// advises. The statements, their number and their order on the wire stay the same; the pool's own parallelism is
// untouched, because only the calls of one client are ordered.
import type { Pool } from "pg";

const SERIALIZED_KEY = Symbol.for("@softure-ai/db/serialized-queries");

type QueryMethod = (...args: unknown[]) => unknown;

/** The part of a pg client (`pg.Client`, a pool's client) the serializer uses. */
export interface SerializableClient {
  query: unknown;
}

type Marked = Record<typeof SERIALIZED_KEY, true | undefined>;

/**
 * Makes `client` run its promise-form queries one at a time, in the order asked; an idle client is called straight
 * through. The callback form and submittables (cursors, streams) pass untouched. Wraps a client once, so calling it
 * again is safe. Returns the same client. A pool built by `createDatabase` or wrapped by `createPostgresHandle` already
 * does this for every client it hands out, `pool.connect()` included; use it for a `pg.Client` the app builds itself.
 */
export function serializeClientQueries<TClient extends SerializableClient>(client: TClient): TClient {
  const marked = client as unknown as Marked;
  if (marked[SERIALIZED_KEY] === true) return client;
  const ownQuery = Object.getOwnPropertyDescriptor(client, "query")?.value as QueryMethod | undefined;
  // Looked up on every call when the method is the prototype's, so a probe installed on the prototype later
  // (`watchQueryOverlaps`) still sees the calls.
  const callQuery = (args: unknown[]): unknown => {
    const query = ownQuery ?? (Reflect.get(Object.getPrototypeOf(client) as object, "query", client) as QueryMethod);
    return query.apply(client, args);
  };
  let pending = 0;
  let tail: Promise<unknown> = Promise.resolve();
  const settle = (): void => {
    pending -= 1;
  };

  const serialized: QueryMethod = (...args) => {
    if (!isPromiseFormCall(args)) return callQuery(args);
    const result = pending === 0 ? Promise.resolve(callQuery(args)) : tail.then(() => callQuery(args));
    pending += 1;
    tail = result.then(settle, settle);
    return result;
  };

  Object.defineProperty(client, SERIALIZED_KEY, { value: true });
  Object.defineProperty(client, "query", { value: serialized, writable: true, configurable: true, enumerable: false });
  return client;
}

/**
 * Serializes every client `pool` hands out (`pool.query` and `pool.connect()` alike), through its `acquire` event.
 * Adds the listener once per pool. Returns the same pool. `createDatabase` and `createPostgresHandle` call it.
 */
export function serializePoolQueries<TPool extends Pool>(pool: TPool): TPool {
  const marked = pool as unknown as Marked;
  if (marked[SERIALIZED_KEY] === true) return pool;
  Object.defineProperty(pool, SERIALIZED_KEY, { value: true });
  pool.on("acquire", (client) => {
    serializeClientQueries(client);
  });
  return pool;
}

/**
 * Whether a `query(...)` call returns a promise: pg's promise form takes no callback (neither as an argument nor as
 * `config.callback`) and is not a submittable. Invalid input (a missing config) is left to the driver to refuse.
 */
function isPromiseFormCall(args: readonly unknown[]): boolean {
  const [config] = args;
  if (config === null || config === undefined) return false;
  if (args.some((arg) => typeof arg === "function")) return false;
  if (typeof config !== "object") return true;
  const fields = config as Record<string, unknown>;
  return typeof fields.submit !== "function" && typeof fields.callback !== "function";
}
