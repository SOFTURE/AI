import { createServer, type Server } from "node:net";
import { PGlite } from "@electric-sql/pglite";

export interface WireDatabase {
  readonly port: number;
  close(): Promise<void>;
}

/** A real Postgres for node-postgres without an install: PGlite answering the wire protocol on a local port. */
export async function startWireDatabase(): Promise<WireDatabase> {
  const database = await PGlite.create();
  let queue = Promise.resolve();
  const server: Server = createServer((socket) => {
    socket.on("data", (data: Buffer) => {
      queue = queue.then(async () => {
        const answer = await database.execProtocolRaw(new Uint8Array(data));
        if (answer.length > 0) socket.write(answer);
      });
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the wire database has no port");
  return {
    port: address.port,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await database.close();
    },
  };
}
