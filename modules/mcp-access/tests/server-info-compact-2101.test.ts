// `get_server_info` with `tools: "compact"` (#2101): the full contract of every tool grows with the tool list (about
// 270 KB for 71 tools in an adopting app), so the compact form lists names and descriptions only and answers the input
// schemas of the tools named in `name` or `names`.
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { mcpAccessMessages, type McpServerIdentity } from "@softure-ai/mcp-access";
import {
  createMcpServerFactory,
  listServedTools,
  SERVER_INFO_TOOL_NAME,
  type McpBuildInfo,
  type McpServerFactory,
  type ServerInfoToolOptions,
} from "@softure-ai/mcp-access/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createConfig, OPTIONS } from "./support.js";

const WRITER: McpServerIdentity = { userId: "00000000-0000-4000-8000-000000000002", canWrite: true, tokenId: "token-1" };
const BUILD: McpBuildInfo = { release: "v1.4.0", commit: "abc1234", builtAt: "2026-10-29T10:00:00.000Z", startedAt: "2026-10-29T10:05:00.000Z" };
const EN = mcpAccessMessages.en.serverInfoTool;

interface ToolCallResult {
  readonly isError?: boolean;
  readonly content?: readonly { readonly text?: string }[];
}

interface ContractAnswer {
  readonly toolsForm?: string;
  readonly toolsHint: string;
  readonly tools: readonly { readonly name: string; readonly description?: string; readonly inputSchema?: unknown }[];
  readonly toolNames?: readonly string[];
  readonly unknownNames?: readonly string[];
}

interface ListedTool {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema?: {
    readonly properties?: Readonly<Record<string, { readonly type?: string; readonly maxItems?: number; readonly description?: string }>>;
    readonly required?: readonly string[];
  };
}

function registerNoteTools(server: McpServer): void {
  server.registerTool("search_notes", { description: "Finds notes.", inputSchema: z.object({ query: z.string(), limit: z.number().int().max(50).optional() }) }, () => ({ content: [] }));
  server.registerTool("add_note", { description: "Adds a note.", inputSchema: z.object({ text: z.string() }) }, () => ({ content: [] }));
  server.registerTool("delete_note", { description: "Deletes a note.", inputSchema: z.object({ id: z.string() }) }, () => ({ content: [] }));
}

function createFactory(serverInfoTool: ServerInfoToolOptions, strictToolInput = true): McpServerFactory {
  return createMcpServerFactory({ name: "acme", registerTools: registerNoteTools, serverInfoTool, strictToolInput });
}

async function callTool(factory: McpServerFactory, args: Record<string, unknown>): Promise<{ readonly result: ToolCallResult; readonly text: string }> {
  const handler = createMcpHandler(() => factory(WRITER), { responseMode: "json" });
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: SERVER_INFO_TOOL_NAME, arguments: args } }),
    }),
  );
  const body = await response.text();
  const data = body.startsWith("event:") ? (body.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? "null") : body;
  const result = (JSON.parse(data) as { result: ToolCallResult }).result;
  return { result, text: result.content?.[0]?.text ?? "null" };
}

async function callContract(factory: McpServerFactory, args: Record<string, unknown> = {}): Promise<ContractAnswer> {
  const { result, text } = await callTool(factory, args);
  expect(result.isError).toBeUndefined();
  return JSON.parse(text) as ContractAnswer;
}

async function readServerInfoTool(factory: McpServerFactory): Promise<ListedTool | undefined> {
  const listed = (await listServedTools(() => factory(WRITER))) as readonly ListedTool[];
  return listed.find((tool) => tool.name === SERVER_INFO_TOOL_NAME);
}

describe('get_server_info with tools: "compact"', () => {
  it("lists every served tool's name and description without input schemas, and says so", async () => {
    const factory = createFactory({ buildInfo: () => BUILD, tools: "compact" });
    const listed = await listServedTools(() => factory(WRITER));

    const answer = await callContract(factory);

    expect(answer.toolsForm).toBe("compact");
    expect(answer.tools).toEqual(listed.map((tool) => ({ name: tool.name, description: tool.description })));
    expect(answer.toolsHint).toBe(EN.compactToolsHint);
    expect(answer.toolsHint).toContain("`names`");
    expect(answer.toolNames).toBeUndefined();
  });

  it("answers one named tool's full contract", async () => {
    const answer = await callContract(createFactory({ buildInfo: () => BUILD, tools: "compact" }), { name: "search_notes" });

    expect(answer.toolsForm).toBe("full");
    expect(answer.toolsHint).toBe(EN.toolsHint);
    expect(answer.tools).toHaveLength(1);
    expect(answer.tools[0]).toMatchObject({ name: "search_notes", description: "Finds notes." });
    expect(answer.tools[0]?.inputSchema).toMatchObject({ properties: { limit: { maximum: 50 } }, required: ["query"] });
  });

  it("answers several named tools in served order, each once, name and names together", async () => {
    const factory = createFactory({ buildInfo: () => BUILD, tools: "compact" });
    const listed = await listServedTools(() => factory(WRITER));

    const answer = await callContract(factory, { name: "delete_note", names: ["delete_note", "search_notes"] });

    expect(answer.toolsForm).toBe("full");
    expect(answer.tools).toEqual(
      listed.filter((tool) => tool.name === "search_notes" || tool.name === "delete_note").map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })),
    );
    expect(answer.unknownNames).toBeUndefined();
  });

  it("answers the known tools of a partly unknown list, with the unknown names and every served name", async () => {
    const answer = await callContract(createFactory({ buildInfo: () => BUILD, tools: "compact" }), { names: ["add_note", "missing_tool"] });

    expect(answer.tools.map((tool) => tool.name)).toEqual(["add_note"]);
    expect(answer.unknownNames).toEqual(["missing_tool"]);
    expect(answer.toolNames).toEqual(["add_note", "delete_note", SERVER_INFO_TOOL_NAME, "search_notes"]);
    expect(answer.toolsHint).toBe(EN.unknownNamesHint);
  });

  it("answers no tool and every served name when no name is known", async () => {
    const answer = await callContract(createFactory({ buildInfo: () => BUILD, tools: "compact" }), { names: ["missing_tool"] });

    expect(answer.tools).toEqual([]);
    expect(answer.unknownNames).toEqual(["missing_tool"]);
    expect(answer.toolNames).toEqual(["add_note", "delete_note", SERVER_INFO_TOOL_NAME, "search_notes"]);
    expect(answer.toolsHint).toBe(EN.unknownToolHint);
  });

  it("takes optional name and names inputs, names bounded to 20, and a description that tells how to read schemas", async () => {
    const tool = await readServerInfoTool(createFactory({ buildInfo: () => BUILD, tools: "compact" }));

    expect(tool?.inputSchema?.properties?.name).toMatchObject({ type: "string", description: EN.nameInputDescription });
    expect(tool?.inputSchema?.properties?.names).toMatchObject({ type: "array", maxItems: 20, description: EN.namesInputDescription });
    expect(tool?.inputSchema?.required).toBeUndefined();
    expect(tool?.description).toBe(EN.descriptionCompact);
  });

  it("refuses more than 20 names", async () => {
    const names = Array.from({ length: 21 }, (_, index) => `tool_${String(index)}`);

    const { result } = await callTool(createFactory({ buildInfo: () => BUILD, tools: "compact" }), { names });

    expect(result.isError).toBe(true);
  });

  it("answers far less than the full contract", async () => {
    const compact = await callTool(createFactory({ buildInfo: () => BUILD, tools: "compact" }), {});
    const full = await callTool(createFactory({ buildInfo: () => BUILD, tools: true }), {});

    expect(compact.text).not.toContain("inputSchema");
    expect(compact.text.length).toBeLessThan(full.text.length);
  });

  it("keeps tools: true as it was: the name input only, the old description, no form in the answer", async () => {
    const factory = createFactory({ buildInfo: () => BUILD, tools: true });
    const tool = await readServerInfoTool(factory);
    const answer = await callContract(factory);

    expect(Object.keys(tool?.inputSchema?.properties ?? {})).toEqual(["name"]);
    expect(tool?.description).toBe(EN.descriptionWithTools);
    expect(answer).not.toHaveProperty("toolsForm");
    expect(answer.tools.every((entry) => "inputSchema" in entry)).toBe(true);
  });

  it("takes the compact texts from the app's messages, and the options' description wins", async () => {
    const texts = {
      descriptionCompact: "App: which build answers, and the tools by name.",
      namesInputDescription: "App: several tools' names.",
      compactToolsHint: "App: pass a name for its schema.",
      unknownNamesHint: "App: some names are unknown.",
    };
    const config = createConfig({ ...OPTIONS, messages: { en: { serverInfoTool: texts } } });
    const factory = createFactory({ buildInfo: () => BUILD, tools: "compact", config });
    const tool = await readServerInfoTool(factory);

    expect(tool?.description).toBe(texts.descriptionCompact);
    expect(tool?.inputSchema?.properties?.names?.description).toBe(texts.namesInputDescription);
    expect((await callContract(factory)).toolsHint).toBe(texts.compactToolsHint);
    expect((await callContract(factory, { names: ["add_note", "missing_tool"] })).toolsHint).toBe(texts.unknownNamesHint);
    expect((await readServerInfoTool(createFactory({ buildInfo: () => BUILD, tools: "compact", config, description: "Own." })))?.description).toBe("Own.");
  });
});
