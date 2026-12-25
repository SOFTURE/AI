// Statement counts for unit tests (issue #2050): the number of statements a page or a write sends is a property of
// the code, the same on every machine, so a suite can assert it where it cannot assert a duration. The count is taken
// on the PGlite instance, the one object every statement passes through: drizzle sends plain statements through
// `client.query`, a transaction through `client.transaction`, and the transaction's statements (savepoints included)
// through `query` on the transaction's own object. A wrapper on a drizzle handle or a pool would miss those.
import type { PGlite, Transaction } from "@electric-sql/pglite";

/** What a test database was asked to run while a recording watched it. */
export interface StatementLog {
  /** Every statement in the order it was sent, the ones inside transactions included. */
  readonly statements: readonly string[];
  /** The statements sent on a transaction's own connection, in order. */
  readonly inTransaction: readonly string[];
  /** How many transactions were opened. PGlite sends their `BEGIN` and `COMMIT` itself, so they are not statements here. */
  readonly transactions: number;
}

/** A test database (`createTestDatabase`'s result) or its drizzle `db`. */
export type StatementLogTarget = { readonly client: PGlite } | { readonly $client: PGlite };

type QueryCall = (query: string, ...rest: unknown[]) => Promise<unknown>;
type ExecCall = (query: string, ...rest: unknown[]) => Promise<unknown>;
type TransactionCall = (callback: (tx: Transaction) => Promise<unknown>) => Promise<unknown>;

interface Countable {
  query: QueryCall;
  exec: ExecCall;
}

interface CountableClient extends Countable {
  transaction: TransactionCall;
}

const recording = new WeakSet<object>();
const WRAPPED_METHODS = ["query", "exec", "transaction"] as const;

/**
 * Records the statements `run` sends through a PGlite test database: plain ones, the ones on a transaction's own
 * connection, and how many transactions were opened. The wrappers are removed when `run` settles, also when it throws.
 * Throws when the handle has no PGlite client (a counter on the wrong object would count zero and pass every ceiling)
 * and when another recording on the same database is still running. A multi-statement `exec` call counts as one.
 */
export async function recordStatements(target: StatementLogTarget, run: () => Promise<unknown>): Promise<StatementLog> {
  const client = findClient(target);
  if (recording.has(client)) {
    throw new Error("recordStatements: a recording on this database is already running; run them one after another");
  }
  recording.add(client);
  const statements: string[] = [];
  const inTransaction: string[] = [];
  let transactions = 0;
  const saved = WRAPPED_METHODS.map((method) => [method, Object.getOwnPropertyDescriptor(client, method)] as const);
  const { query, exec, transaction } = client;

  client.query = (text, ...rest) => {
    statements.push(text);
    return query.call(client, text, ...rest);
  };
  client.exec = (text, ...rest) => {
    statements.push(text);
    return exec.call(client, text, ...rest);
  };
  client.transaction = (callback) => {
    transactions += 1;
    return transaction.call(client, (tx) => {
      watchTransaction(tx as unknown as Countable, (text) => {
        statements.push(text);
        inTransaction.push(text);
      });
      return callback(tx);
    });
  };

  try {
    await run();
  } finally {
    for (const [method, descriptor] of saved) {
      if (descriptor === undefined) {
        delete (client as Partial<CountableClient>)[method];
      } else {
        Object.defineProperty(client, method, descriptor);
      }
    }
    recording.delete(client);
  }
  return { statements, inTransaction, transactions };
}

/** The number of statements `run` sends through a PGlite test database: `recordStatements(...).statements.length`. */
export async function countStatements(target: StatementLogTarget, run: () => Promise<unknown>): Promise<number> {
  return (await recordStatements(target, run)).statements.length;
}

function findClient(target: StatementLogTarget): CountableClient {
  const candidate: unknown = "client" in target ? target.client : "$client" in target ? target.$client : undefined;
  if (!isCountableClient(candidate)) {
    throw new Error(
      "recordStatements: the handle has no PGlite client; pass a test database from createTestDatabase or its drizzle db",
    );
  }
  return candidate;
}

function isCountableClient(value: unknown): value is CountableClient {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.query === "function" && typeof record.exec === "function" && typeof record.transaction === "function";
}

// A transaction object lives only for its callback, so its wrappers are never put back.
function watchTransaction(tx: Countable, onStatement: (text: string) => void): void {
  const { query, exec } = tx;
  tx.query = (text, ...rest) => {
    onStatement(text);
    return query.call(tx, text, ...rest);
  };
  tx.exec = (text, ...rest) => {
    onStatement(text);
    return exec.call(tx, text, ...rest);
  };
}
