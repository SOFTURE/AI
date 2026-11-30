// Server options built per request: an app's instructions can carry the account's own text while the factory keeps
// measuring the tool list once per access level, without reading the account.
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { McpServerIdentity } from "@softure-ai/mcp-access";
import { createMcpServerFactory, type McpServerFactory } from "@softure-ai/mcp-access/server";
import { describe, expect, it, vi } from "vitest";

const ANNA: McpServerIdentity = { userId: "00000000-0000-4000-8000-00000000000a", canWrite: false, tokenId: "token-a" };
const BEN: McpServerIdentity = { userId: "00000000-0000-4000-8000-00000000000b", canWrite: false, tokenId: "token-b" };

/** What a client reads from `initialize`: the server's version and its instructions. */
async function initialize(createServer: McpServerFactory, identity: McpServerIdentity): Promise<{ version: string; instructions?: string }> {
  const handler = createMcpHandler(() => createServer(identity), { responseMode: "json" });
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } },
      }),
    }),
  );
  const body = await response.text();
  const data = body.startsWith("event:") ? (body.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? "null") : body;
  const answer = JSON.parse(data) as { result?: { serverInfo: { version: string }; instructions?: string } };
  if (answer.result === undefined) throw new Error(`initialize gave no result: ${body}`);
  return { version: answer.result.serverInfo.version, ...(answer.result.instructions === undefined ? {} : { instructions: answer.result.instructions }) };
}

const registerWhoami = (server: Parameters<Parameters<typeof createMcpServerFactory>[0]["registerTools"]>[0]): void => {
  server.registerTool("whoami", { description: "Says whose account this is." }, () => ({ content: [] }));
};

describe("createMcpServerFactory with serverOptions as a function", () => {
  it("serves each identity the instructions built for it", async () => {
    const createServer = createMcpServerFactory({
      name: "notes",
      serverOptions: (identity) => Promise.resolve({ instructions: `Notes of ${identity.tokenId}.` }),
      registerTools: registerWhoami,
    });

    expect((await initialize(createServer, ANNA)).instructions).toBe("Notes of token-a.");
    expect((await initialize(createServer, BEN)).instructions).toBe("Notes of token-b.");
  });

  it("never reads the options to measure the tool list, and the version matches fixed options", async () => {
    const readOptions = vi.fn((identity: McpServerIdentity) => ({ instructions: `Notes of ${identity.tokenId}.` }));
    const perRequest = createMcpServerFactory({ name: "notes", serverOptions: readOptions, registerTools: registerWhoami });
    const fixed = createMcpServerFactory({ name: "notes", serverOptions: { instructions: "Notes." }, registerTools: registerWhoami });

    const version = await perRequest.toolListVersion(ANNA);

    expect(readOptions).not.toHaveBeenCalled();
    expect(version).toBe(await fixed.toolListVersion(ANNA));
    await perRequest(ANNA);
    expect(readOptions).toHaveBeenCalledTimes(1);
    expect(readOptions).toHaveBeenCalledWith(ANNA);
  });

  it("fails the server when the options cannot be built", async () => {
    const createServer = createMcpServerFactory({
      name: "notes",
      serverOptions: () => Promise.reject(new Error("description store down")),
      registerTools: registerWhoami,
    });

    await expect(createServer(ANNA)).rejects.toThrow("description store down");
  });

  it("keeps fixed options as they were", async () => {
    const createServer = createMcpServerFactory({ name: "notes", serverOptions: { instructions: "Notes." }, registerTools: registerWhoami });

    expect((await initialize(createServer, ANNA)).instructions).toBe("Notes.");
  });
});
