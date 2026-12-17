// What the adapter hands the server functions: the registered config, the process-wide database handle and the
// wall clock.
import { selectMessages, systemClock, getModule, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { getConfiguredDatabase } from "@softure-ai/db/request";
import type { EntityResolutionMessages } from "../messages/index.js";
import type { EntityResolutionContext } from "../server/store.js";

export async function getEntityResolutionContext(config: SoftureConfig = getSoftureConfig()): Promise<EntityResolutionContext> {
  if (config.database === null) {
    // Unreachable for a validated config: the module has a database schema.
    throw new Error("@softure-ai/entity-resolution: softure.config.ts has no database; entity resolution needs one");
  }
  const { db } = await getConfiguredDatabase(config.database);
  return { db, clock: systemClock, config };
}

function getEntityResolutionModule(config: SoftureConfig) {
  const module = getModule(config, "entity-resolution");
  if (module === undefined) throw new Error("@softure-ai/entity-resolution: the module is not enabled; add entityResolution({ ... }) to modules in softure.config.ts");
  return module;
}

export function getEntityResolutionMessages(config: SoftureConfig): EntityResolutionMessages {
  // The module factory merged the dictionaries; their shape is the module's own.
  return selectMessages(getEntityResolutionModule(config).messages, config.locale) as EntityResolutionMessages;
}

/** The admin page's path (`routes.admin`), refreshed after every admin action. */
export function getAdminRoute(config: SoftureConfig): string {
  const path = getEntityResolutionModule(config).routes.admin;
  // The manifest declares the route, so a missing one means a broken module definition.
  if (path === undefined) throw new Error('@softure-ai/entity-resolution: route "admin" is missing from the module manifest');
  return path;
}
