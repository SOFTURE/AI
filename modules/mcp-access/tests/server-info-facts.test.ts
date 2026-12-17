// The app's own facts in `get_server_info` (`serverInfoTool.facts`): an assistant reads, in the same call that names the
// build, facts only the app knows, such as its data volume's free space.
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { McpServerIdentity } from "@softure-ai/mcp-access";
import { createMcpServerFactory, SERVER_INFO_TOOL_NAME, type McpBuildInfo, type ServerInfoToolOptions } from "@softure-ai/mcp-access/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const READER: McpServerIdentity = { userId: "00000000-0000-4000-8000-000000000002", canWrite: false, tokenId: "token-1" };
const BUILD: McpBuildInfo = { release: "v1.4.0", commit: "abc1234", builtAt: "2026-10-29T10:00:00.000Z", startedAt: "2026-10-29T10:05:00.000Z" };

async function readServerInfo(serverInfoTool: ServerInfoToolOptions): Promise<{ readonly isError?: boolean; readonly json: Record<string, unknown> }> {
  const factory = createMcpServerFactory({ name: "acme", registerTools: () => undefined, serverInfoTool });
  const handler = createMcpHandler(() => factory(READER), { responseMode: "json" });
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: SERVER_INFO_TOOL_NAME, arguments: {} } }),
    }),
  );
  const text = await response.text();
  const data = text.startsWith("event:") ? (text.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? "null") : text;
  const body = JSON.parse(data) as { result?: { content?: readonly { text?: string }[]; isError?: boolean } };
  return { ...(body.result?.isError === undefined ? {} : { isError: body.result.isError }), json: JSON.parse(body.result?.content?.[0]?.text ?? "null") as Record<string, unknown> };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("get_server_info facts", () => {
  it("adds the app's facts to the answer, read on every call", async () => {
    let free = 5;
    const options: ServerInfoToolOptions = { buildInfo: () => BUILD, facts: () => ({ disk: { free: free++ } }) };

    const first = await readServerInfo(options);
    const second = await readServerInfo(options);

    expect(first.json).toEqual({ disk: { free: 5 }, server: { name: "acme", version: expect.stringMatching(/^1\.0\.0-tools-/) as unknown }, ...BUILD });
    expect(second.json.disk).toEqual({ free: 6 });
  });

  it("awaits an async reader", async () => {
    const answer = await readServerInfo({ buildInfo: () => BUILD, facts: () => Promise.resolve({ queue: 3 }) });

    expect(answer.json.queue).toBe(3);
  });

  it("keeps the tool's own keys over a fact of the same name", async () => {
    const answer = await readServerInfo({ buildInfo: () => BUILD, facts: () => ({ release: "fake", server: "fake", extra: true }) });

    expect(answer.json).toMatchObject({ release: "v1.4.0", server: { name: "acme" }, extra: true });
  });

  it("answers the build info without facts and logs only the error class when the reader fails", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const answer = await readServerInfo({
      buildInfo: () => BUILD,
      facts: () => Promise.reject(new TypeError("statfs /data failed")),
    });

    expect(answer.isError).toBeUndefined();
    expect(answer.json).toEqual({ server: { name: "acme", version: expect.any(String) as unknown }, ...BUILD });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(String(errorLog.mock.calls[0]?.[0])).toContain("facts reader failed");
    expect(String(errorLog.mock.calls[0]?.[0])).not.toContain("statfs /data failed");
  });

  it("answers no facts when the app passes no reader", async () => {
    const answer = await readServerInfo({ buildInfo: () => BUILD });

    expect(Object.keys(answer.json).sort()).toEqual(["builtAt", "commit", "release", "server", "startedAt"]);
  });
});
