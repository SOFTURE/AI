import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { PageRequest } from "./sections.js";

/** Where a Next.js build lists its server actions, relative to the build directory (`.next`). */
export const SERVER_REFERENCE_MANIFEST = "server/server-reference-manifest.json";

/**
 * The server actions of a Next.js build: a map from `<file>#<export>` (as the manifest names the file, e.g.
 * `app/settings/actions.ts#saveSettings`) to the action id a request sends in `next-action`. Read from
 * `<buildDir>/server/server-reference-manifest.json` (`node[id] = { filename, exportedName }`); an action without both
 * names is left out. A missing or unreadable manifest fails naming its path: build the app first.
 */
export async function readServerActionIds(buildDir: string): Promise<Map<string, string>> {
  const path = join(buildDir, SERVER_REFERENCE_MANIFEST);
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(`Could not read the server actions from ${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  const node = isRecord(manifest) ? manifest.node : undefined;
  if (!isRecord(node)) throw new Error(`${path} has no "node" actions: is it a Next.js server reference manifest?`);
  const ids = new Map<string, string>();
  for (const [id, entry] of Object.entries(node)) {
    if (!isRecord(entry)) continue;
    const { filename, exportedName } = entry;
    if (typeof filename === "string" && typeof exportedName === "string") ids.set(`${filename}#${exportedName}`, id);
  }
  return ids;
}

export interface ServerActionRequestOptions {
  /** The action id, from `readServerActionIds`. */
  readonly id: string;
  /** The page the action is posted to, as the browser does (the page that renders the form). */
  readonly page: string;
  /** The action's arguments: plain JSON values, sent as the array the client sends. Default: none. */
  readonly args?: readonly unknown[];
  readonly cookie?: string;
}

/** A `{ path, init }` that calls a server action over HTTP, for a `benchRequests` entry. */
export function serverActionRequest(options: ServerActionRequestOptions): { path: string; init: PageRequest } {
  return {
    path: options.page,
    init: {
      method: "POST",
      headers: { "next-action": options.id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(options.args ?? []),
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
