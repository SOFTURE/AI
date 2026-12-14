import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";

export type FakePostgres = {
  readonly url: string;
  /** The statements the server received, as sent. */
  readonly statements: string[];
  close(): Promise<void>;
};

/**
 * Just enough of the PostgreSQL wire protocol for `pg` to connect without a password and run queries, simple and
 * extended: every query answers with no rows. Tests only.
 */
export async function startFakePostgres(): Promise<FakePostgres> {
  const statements: string[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    serve(socket, statements);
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

function serve(socket: Socket, statements: string[]): void {
  let buffer = Buffer.alloc(0);
  let isStarted = false;
  let pending: string[] = [];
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
        statements.push(readCString(body, 0));
        socket.write(Buffer.concat([message("C", cString("SELECT 0")), message("Z", Buffer.from("I"))]));
      } else if (type === "P") {
        // Parse: statement name, then the text.
        const name = readCString(body, 0);
        statements.push(readCString(body, Buffer.byteLength(name) + 1));
        pending.push("1");
      } else if (type === "B") {
        pending.push("2");
      } else if (type === "D") {
        pending.push("n");
      } else if (type === "E") {
        pending.push("C");
      } else if (type === "S") {
        const replies = pending.map((reply) => (reply === "C" ? message("C", cString("SELECT 0")) : message(reply, Buffer.alloc(0))));
        socket.write(Buffer.concat([...replies, message("Z", Buffer.from("I"))]));
        pending = [];
      } else if (type === "X") {
        socket.end();
        return;
      }
    }
  });
}

function message(type: string, body: Buffer): Buffer {
  return Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
}

function int32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
}

function cString(text: string): Buffer {
  return Buffer.concat([Buffer.from(text), Buffer.from([0])]);
}

function readCString(buffer: Buffer, start: number): string {
  const end = buffer.indexOf(0, start);
  return buffer.subarray(start, end === -1 ? buffer.length : end).toString();
}
