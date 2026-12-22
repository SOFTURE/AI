import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";

export type FakePostgres = {
  readonly url: string;
  /** The statements the server received, as sent. */
  readonly statements: string[];
  close(): Promise<void>;
};

export type FakePostgresOptions = {
  /** How many rows (one text column, `n`) a statement answers with; no rows and no row description by default. */
  rowsFor?: (statement: string) => number;
  /** The error a statement fails with (SQLSTATE `code` and the server's `message`); none by default. */
  errorFor?: (statement: string) => FakePostgresError | undefined;
};

export type FakePostgresError = { readonly code: string; readonly message: string };

/**
 * Just enough of the PostgreSQL wire protocol for `pg` to connect without a password and run queries, simple and
 * extended: every query answers with the rows `rowsFor` gives it, by default none. Tests only.
 */
export async function startFakePostgres(options: FakePostgresOptions = {}): Promise<FakePostgres> {
  const rowsFor = options.rowsFor ?? (() => 0);
  const errorFor = options.errorFor ?? (() => undefined);
  const statements: string[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    serve(socket, statements, { rowsFor, errorFor });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `postgres://app@127.0.0.1:${String(port)}/app`,
    statements,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

type Answers = Required<FakePostgresOptions>;

function serve(socket: Socket, statements: string[], { rowsFor, errorFor }: Answers): void {
  let buffer = Buffer.alloc(0);
  let isStarted = false;
  let pending: Buffer[] = [];
  let parsed = "";
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (!isStarted) {
        if (buffer.length < 4) return;
        const length = buffer.readInt32BE(0);
        if (buffer.length < length) return;
        buffer = buffer.subarray(length);
        isStarted = true;
        socket.write(Buffer.concat([message("R", int32(0)), message("Z", Buffer.from("I"))]));
        continue;
      }
      if (buffer.length < 5) return;
      const type = String.fromCharCode(buffer[0] ?? 0);
      const length = buffer.readInt32BE(1);
      if (buffer.length < length + 1) return;
      const body = buffer.subarray(5, length + 1);
      buffer = buffer.subarray(length + 1);
      if (type === "Q") {
        const statement = readCString(body, 0);
        statements.push(statement);
        const error = errorFor(statement);
        if (error !== undefined) {
          socket.write(Buffer.concat([errorResponse(error), message("Z", Buffer.from("I"))]));
          continue;
        }
        const rows = rowsFor(statement);
        const description = rows > 0 ? [rowDescription()] : [];
        socket.write(Buffer.concat([...description, ...dataRows(rows), message("Z", Buffer.from("I"))]));
      } else if (type === "P") {
        // Parse: statement name, then the text.
        const name = readCString(body, 0);
        parsed = readCString(body, Buffer.byteLength(name) + 1);
        statements.push(parsed);
        pending.push(message("1", Buffer.alloc(0)));
      } else if (type === "B") {
        pending.push(message("2", Buffer.alloc(0)));
      } else if (type === "D") {
        pending.push(rowsFor(parsed) > 0 ? rowDescription() : message("n", Buffer.alloc(0)));
      } else if (type === "E") {
        pending.push(...dataRows(rowsFor(parsed)));
      } else if (type === "S") {
        const error = errorFor(parsed);
        const answers = error === undefined ? pending : [errorResponse(error)];
        socket.write(Buffer.concat([...answers, message("Z", Buffer.from("I"))]));
        pending = [];
      } else if (type === "X") {
        socket.end();
        return;
      }
    }
  });
}

/** An `ErrorResponse`: severity, SQLSTATE and message fields. */
function errorResponse(error: FakePostgresError): Buffer {
  const fields = [
    ["S", "ERROR"],
    ["V", "ERROR"],
    ["C", error.code],
    ["M", error.message],
  ].map(([field, value]) => Buffer.concat([Buffer.from(field ?? ""), cString(value ?? "")]));
  return message("E", Buffer.concat([...fields, Buffer.from([0])]));
}

/** One text column named `n`. */
function rowDescription(): Buffer {
  const field = Buffer.concat([cString("n"), int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0)]);
  return message("T", Buffer.concat([int16(1), field]));
}

/** `count` rows whose one column holds the row's number, then the command tag. */
function dataRows(count: number): Buffer[] {
  const rows = Array.from({ length: count }, (_unused, index) => {
    const value = Buffer.from(String(index + 1));
    return message("D", Buffer.concat([int16(1), int32(value.length), value]));
  });
  return [...rows, message("C", cString(`SELECT ${String(count)}`))];
}

function message(type: string, body: Buffer): Buffer {
  return Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
}

function int32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
}

function int16(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeInt16BE(value);
  return buffer;
}

function cString(text: string): Buffer {
  return Buffer.concat([Buffer.from(text), Buffer.from([0])]);
}

function readCString(buffer: Buffer, start: number): string {
  const end = buffer.indexOf(0, start);
  return buffer.subarray(start, end === -1 ? buffer.length : end).toString();
}
