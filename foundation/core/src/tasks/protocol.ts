// The messages between a task pool and its worker script. Both sides import only these types, so the worker side
// stays free of run-time imports beyond `node:worker_threads`.

/** A task: plain data in, plain data (or a promise of it) out. */
// `never[]` accepts every parameter list, so any function with plain parameters fits the registry.
export type TaskFunction = (...args: never[]) => unknown;

/** The tasks a pool runs, by name. The app owns it; the worker script serves the same object. */
export type TaskRegistry = Readonly<Record<string, TaskFunction>>;

/** The pool asks the worker to run one task. */
export interface TaskRequestMessage {
  readonly id: number;
  readonly name: string;
  readonly args: readonly unknown[];
}

/** What a task threw, as far as a structured clone carries it. */
export interface TaskThrown {
  readonly name: string;
  readonly message: string;
  readonly stack: string | undefined;
}

/** The worker answers one request. */
export type TaskResponseMessage =
  | { readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly id: number; readonly ok: false; readonly thrown: TaskThrown };
