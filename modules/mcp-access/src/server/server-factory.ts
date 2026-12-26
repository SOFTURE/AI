// The app's MCP server factory with a version that follows its tool list. The tools are measured once
// per access level (a read-only token sees fewer tools) on a recording server, and each request's
// server answers `initialize` with that level's version, so a client drops its cached `tools/list`
// whenever a release changes a tool. The factory plugs into `createMcpEndpoint`, `serveMcpStdio` and
// the catalog check like a hand-written one.
//
//   export const createServer = createMcpServerFactory({
//     name: "acme",
//     registerTools: (server, identity) => registerNoteTools(server, identity),
//   });
import { McpServer, type McpServerOptions } from "@modelcontextprotocol/server";
import type { McpServerIdentity } from "../contract.js";
import type { VersionedMcpServerFactory } from "./endpoint.js";
import { withStrictToolInput, type StrictToolInputOptions } from "./strict-input.js";
import { registerServerInfoTool, type ServerInfoToolOptions } from "./server-info.js";
import { describeToolList, listRecordedTools, type ServedTool, type ToolListMeasurement } from "./tool-list.js";

export interface McpServerFactoryOptions {
  /** `serverInfo.name`. */
  readonly name: string;
  /** `serverInfo.title`, the name a client shows. */
  readonly title?: string;
  /** The `MAJOR.MINOR.PATCH` before `-tools-`. Default: `1.0.0`. */
  readonly release?: string;
  /** A fixed `serverInfo.version` instead of the measured one. */
  readonly version?: string;
  /**
   * The server's options (`instructions`, `capabilities`). A function builds them per request from the identity, so
   * the instructions can carry the account's own text; it runs only for served servers, never for the measurement,
   * so its options must not change the tool list.
   */
  readonly serverOptions?: McpServerOptions | McpServerOptionsReader;
  /**
   * Registers the tools for one request. The tool list may depend on `identity.canWrite` only: it is
   * measured once per access level. A list that depends on the account needs `measureToolList` per call.
   */
  readonly registerTools: (server: McpServer, identity: McpServerIdentity) => unknown;
  /** Every tool's input is strict (`withStrictToolInput`), on the served and the measured server alike. */
  readonly strictToolInput?: boolean | StrictToolInputOptions;
  /**
   * Adds the read-only `get_server_info` tool for every access level: the build info (pass `readBuildInfo` of
   * `@softure-ai/ops/server`) with the served name and version. Off by default. With `tools: true` it also answers the
   * served tool contract of the caller's access level, taken from the measured list (#1078).
   */
  readonly serverInfoTool?: ServerInfoToolOptions;
}

/** Builds one request's server options from its identity. */
export type McpServerOptionsReader = (identity: McpServerIdentity) => McpServerOptions | Promise<McpServerOptions>;

/**
 * An `McpServerFactory` whose servers carry the tool list's version for the identity's access level. Its
 * `toolListVersion(identity)` reads that version without building a server, so `createMcpEndpoint` ties each session
 * to it (#1055).
 */
export function createMcpServerFactory(options: McpServerFactoryOptions): VersionedMcpServerFactory {
  const strictOptions = options.strictToolInput === true ? {} : options.strictToolInput === false ? undefined : options.strictToolInput;
  // The served version and the measured tools reach `get_server_info` here; the recording server registers it with a
  // placeholder version and no tools, since its handler never runs there and neither is part of the listed tool.
  const registerTools = async (server: McpServer, identity: McpServerIdentity, served?: ServedToolList): Promise<void> => {
    const target = strictOptions === undefined ? server : withStrictToolInput(server, strictOptions);
    await options.registerTools(target, identity);
    if (options.serverInfoTool !== undefined) {
      registerServerInfoTool(target, {
        ...options.serverInfoTool,
        server: { name: options.name, version: served?.version ?? "" },
        servedTools: async () => (served === undefined ? [] : (await served.measure()).tools),
      });
    }
  };
  const fixedOptions = typeof options.serverOptions === "function" ? undefined : options.serverOptions;
  const readServerOptions = async (identity: McpServerIdentity): Promise<McpServerOptions | undefined> =>
    typeof options.serverOptions === "function" ? await options.serverOptions(identity) : fixedOptions;
  const measurements = new Map<boolean, Promise<MeasuredToolList>>();

  // The promise is cached, so parallel first requests measure once; a failed measurement is dropped so
  // the next request tries again instead of failing for good.
  const measure = (identity: McpServerIdentity): Promise<MeasuredToolList> => {
    const cached = measurements.get(identity.canWrite);
    if (cached !== undefined) return cached;
    const release = options.release;
    const measurement = listRecordedTools((server) => registerTools(server, identity), {
      ...(release === undefined ? {} : { release }),
      name: options.name,
      ...(fixedOptions === undefined ? {} : { serverOptions: fixedOptions }),
    }).then((tools) => ({ ...describeToolList(tools, release), tools }));
    measurements.set(identity.canWrite, measurement);
    void measurement.catch(() => measurements.delete(identity.canWrite));
    return measurement;
  };

  const toolListVersion = async (identity: McpServerIdentity): Promise<string> => options.version ?? (await measure(identity)).toolListVersion;
  const factory = async (identity: McpServerIdentity): Promise<McpServer> => {
    const [version, serverOptions] = await Promise.all([toolListVersion(identity), readServerOptions(identity)]);
    const server = new McpServer({ name: options.name, version, ...(options.title === undefined ? {} : { title: options.title }) }, serverOptions);
    await registerTools(server, identity, { version, measure: () => measure(identity) });
    return server;
  };
  const servedToolNames = async (identity: McpServerIdentity): Promise<readonly string[]> => (await measure(identity)).tools.map((tool) => tool.name);
  return Object.assign(factory, { toolListVersion, servedToolNames });
}

/** The measured version with the tools it was computed from, as `tools/list` answers them. */
interface MeasuredToolList extends ToolListMeasurement {
  readonly tools: readonly ServedTool[];
}

/** What a served server's `get_server_info` reads: its version and its access level's measurement. */
interface ServedToolList {
  readonly version: string;
  /** Read only when the tool answers the contract, so a fixed version still measures nothing otherwise. */
  readonly measure: () => Promise<MeasuredToolList>;
}
