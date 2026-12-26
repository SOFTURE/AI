// The `get_server_info` tool (#885): an assistant checks a "done" against production in one call. It answers the
// public facts of the ops build info route (release, commit, build and start times, the optional changelog) and the
// name and version the server answered at `initialize`, which follows the tool list. It reads no user data.
//
// With `tools: true` (#1078) it also answers the served tool contract: each tool's name, description and input schema
// as `tools/list` answers them for the caller's access level. A hosted client may keep a stale tool list for good, but
// it never caches a tool result, so the model can always read the current contract in-band.
//
// That full contract grows with the tool list (about 270 KB for 71 tools in an adopting app), so `tools: "compact"`
// (#2101) lists each tool's name and description only and answers the input schemas of the tools named in `name` or
// `names`. The answer says its form (`toolsForm`) and, in its hint, how to read a schema.
//
// An app may add its own facts (`facts`), such as its data volume's free space, read on each call.
//
// The app passes the build info reader, so `/server` never loads `@softure-ai/ops` (an optional peer):
//
//   import { readBuildInfo } from "@softure-ai/ops/server";
//   createMcpServerFactory({ name: "acme", registerTools, serverInfoTool: { buildInfo: () => readBuildInfo() } });
import type { McpServer } from "@modelcontextprotocol/server";
import { errorLogLabel, type SoftureConfig } from "@softure-ai/core";
import { z } from "zod";
import { en } from "../messages/en.js";
import type { McpAccessMessages } from "../messages/index.js";
import { getMcpAccessMessages } from "./options.js";
import type { ServedTool } from "./tool-list.js";
import { toolResult } from "./tools.js";

export const SERVER_INFO_TOOL_NAME = "get_server_info";

/** The most tool names one `get_server_info` call with `tools: "compact"` takes in `names`. */
export const MAX_SERVER_INFO_NAMES = 20;

/** The build info of `@softure-ai/ops` (`readBuildInfo()`), typed by shape so mcp-access does not import ops. */
export interface McpBuildInfo {
  readonly release: string | null;
  readonly commit: string | null;
  readonly builtAt: string | null;
  readonly startedAt: string;
}

export interface ServerInfoToolOptions {
  /** The build info, e.g. `() => readBuildInfo()` from `@softure-ai/ops/server` with the route's options. */
  readonly buildInfo: () => McpBuildInfo | Promise<McpBuildInfo>;
  /** The changelog the build info route answers, when the app passes one there. Only what is public. */
  readonly changelog?: () => unknown;
  /**
   * Also answers the served tool contract (`tools`), with an optional `name` input that narrows it to one tool. `true`
   * answers every tool's description and input schema; `"compact"` answers every tool's name and description, and the
   * full contract only of the tools named in `name` or `names` (up to {@link MAX_SERVER_INFO_NAMES}). Turning it on
   * changes the tool's input schema, so the version changes once. Default: off.
   */
  readonly tools?: boolean | "compact";
  /**
   * The app's config: the tool's texts (`serverInfoTool` of the messages) follow its locale and overrides (#1117).
   * Default: the built-in English dictionary.
   */
  readonly config?: SoftureConfig;
  /** Default: `serverInfoTool.description` (or `descriptionWithTools`) of the messages. */
  readonly description?: string;
  /**
   * The app's own facts, added to every answer under their keys (e.g. `{ disk: { free: 123 } }`), read on each call.
   * The tool's own keys win over a fact of the same name. A reader that fails adds nothing and logs the error class,
   * so the build info still answers.
   */
  readonly facts?: () => Readonly<Record<string, unknown>> | Promise<Readonly<Record<string, unknown>>>;
}

type ServerInfoToolMessages = McpAccessMessages["serverInfoTool"];

/** One served tool's contract, exactly as `tools/list` answers it. */
export interface ServedToolContract {
  readonly name: string;
  readonly description?: unknown;
  readonly inputSchema: unknown;
}

/** One served tool in the compact list: its name and description, no input schema. */
export interface ServedToolSummary {
  readonly name: string;
  readonly description?: unknown;
}

/** What `initialize` answers as `serverInfo`. */
export interface ServedServerInfo {
  readonly name: string;
  readonly version: string;
}

export interface RegisterServerInfoToolOptions extends ServerInfoToolOptions {
  /** The name and version the server answers at `initialize`; `createMcpServerFactory` passes them in. */
  readonly server: ServedServerInfo;
  /**
   * The tools the caller's `tools/list` answers, read when `tools` is on. `createMcpServerFactory` passes its measured
   * list; a hand-built server passes `() => listServedTools(createServer)` for the caller's access level.
   */
  readonly servedTools?: () => readonly ServedTool[] | Promise<readonly ServedTool[]>;
}

/** The contract part of the answer, with `tools` on. */
export interface ServerInfoToolsAnswer {
  /** Tells the model that the server's contract wins over its own copy, or how to read a schema left out. */
  readonly toolsHint: string;
  /**
   * With `tools: "compact"`: `"compact"` when `tools` holds names and descriptions only, `"full"` when it holds the
   * named tools' input schemas too.
   */
  readonly toolsForm?: "compact" | "full";
  readonly tools: readonly (ServedToolContract | ServedToolSummary)[];
  /** Every served tool's name, when a name matched none. */
  readonly toolNames?: readonly string[];
  /** With `tools: "compact"`: the names asked for that no served tool has. */
  readonly unknownNames?: readonly string[];
}

/** The tool's answer: the app's facts, the served name and version, the build info and, with a provider, the changelog. */
export type ServerInfoAnswer = Readonly<Record<string, unknown>> &
  McpBuildInfo & { readonly server: ServedServerInfo; readonly changelog?: unknown } & Partial<ServerInfoToolsAnswer>;

/**
 * Registers `get_server_info`, read only: no input fields, an optional `name` with `tools: true`, or optional `name`
 * and `names` with `tools: "compact"`. A failing `buildInfo`
 * reaches the SDK, which answers a tool error.
 */
export function registerServerInfoTool(server: McpServer, options: RegisterServerInfoToolOptions): void {
  const annotations = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
  const messages = options.config === undefined ? en.serverInfoTool : getMcpAccessMessages(options.config).serverInfoTool;
  const description =
    options.description ?? (options.tools === true ? messages.descriptionWithTools : options.tools === "compact" ? messages.descriptionCompact : messages.description);
  if (options.tools !== true && options.tools !== "compact") {
    // An empty object rather than no schema, so strict input refuses a field sent to it.
    server.registerTool(SERVER_INFO_TOOL_NAME, { description, inputSchema: z.object({}), annotations }, async () => toolResult(await readServerInfo(options)));
    return;
  }
  const readServedTools = options.servedTools;
  if (readServedTools === undefined) {
    throw new Error(`@softure-ai/mcp-access: get_server_info with tools: ${JSON.stringify(options.tools)} needs servedTools, e.g. () => listServedTools(createServer)`);
  }
  if (options.tools === "compact") {
    const inputSchema = z.object({
      name: z.string().optional().describe(messages.nameInputDescription),
      names: z.array(z.string()).min(1).max(MAX_SERVER_INFO_NAMES).optional().describe(messages.namesInputDescription),
    });
    server.registerTool(SERVER_INFO_TOOL_NAME, { description, inputSchema, annotations }, async ({ name, names }) => {
      const answer = await readServerInfo(options);
      return toolResult({ ...answer, ...describeCompactContract(await readServedTools(), [...(name === undefined ? [] : [name]), ...(names ?? [])], messages) });
    });
    return;
  }
  server.registerTool(
    SERVER_INFO_TOOL_NAME,
    { description, inputSchema: z.object({ name: z.string().optional().describe(messages.nameInputDescription) }), annotations },
    async ({ name }) => {
      const answer = await readServerInfo(options);
      return toolResult({ ...answer, ...describeToolContract(await readServedTools(), name, messages) });
    },
  );
}

async function readServerInfo(options: RegisterServerInfoToolOptions): Promise<ServerInfoAnswer> {
  const { release, commit, builtAt, startedAt } = await options.buildInfo();
  const facts = options.facts === undefined ? {} : await readFacts(options.facts);
  const answer: ServerInfoAnswer = { ...facts, server: { name: options.server.name, version: options.server.version }, release, commit, builtAt, startedAt };
  return options.changelog === undefined ? answer : { ...answer, changelog: await readChangelog(options.changelog) };
}

/** The app's facts; a reader that fails adds none and logs the error class, so the build info still answers. */
async function readFacts(reader: NonNullable<ServerInfoToolOptions["facts"]>): Promise<Readonly<Record<string, unknown>>> {
  try {
    return await reader();
  } catch (error) {
    console.error(`get_server_info: the facts reader failed: ${errorLogLabel(error)}`);
    return {};
  }
}

/** The contract of every served tool, or of the one named; an unknown name answers no tool and every name. */
function describeToolContract(served: readonly ServedTool[], name: string | undefined, messages: ServerInfoToolMessages): ServerInfoToolsAnswer {
  const tools = served.map((tool): ServedToolContract => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }));
  if (name === undefined) return { toolsHint: messages.toolsHint, tools };
  const named = tools.filter((tool) => tool.name === name);
  if (named.length > 0) return { toolsHint: messages.toolsHint, tools: named };
  return { toolsHint: messages.unknownToolHint, tools: [], toolNames: tools.map((tool) => tool.name).sort() };
}

/**
 * The compact contract (#2101): with no name, every tool's name and description; with names, the full contract of the
 * named tools in served order, each once, plus the unknown names and every served name when one matched none.
 */
function describeCompactContract(served: readonly ServedTool[], requested: readonly string[], messages: ServerInfoToolMessages): ServerInfoToolsAnswer {
  if (requested.length === 0) {
    return { toolsForm: "compact", toolsHint: messages.compactToolsHint, tools: served.map((tool): ServedToolSummary => ({ name: tool.name, description: tool.description })) };
  }
  const wanted = new Set(requested);
  const tools = served.filter((tool) => wanted.has(tool.name)).map((tool): ServedToolContract => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }));
  const servedNames = new Set(served.map((tool) => tool.name));
  const unknownNames = [...wanted].filter((name) => !servedNames.has(name));
  if (unknownNames.length === 0) return { toolsForm: "full", toolsHint: messages.toolsHint, tools };
  const toolsHint = tools.length === 0 ? messages.unknownToolHint : messages.unknownNamesHint;
  return { toolsForm: "full", toolsHint, tools, unknownNames, toolNames: [...servedNames].sort() };
}

/** As the build info route: a failing provider answers `null` and logs the error class, so the build info still answers. */
async function readChangelog(provider: () => unknown): Promise<unknown> {
  try {
    return (await provider()) ?? null;
  } catch (error) {
    console.error(`get_server_info: the changelog provider failed: ${errorLogLabel(error)}`);
    return null;
  }
}
