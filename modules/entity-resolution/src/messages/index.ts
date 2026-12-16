import type { CoreErrorCode } from "@softure-ai/core";
import type { EntityResolutionErrorCode } from "../contract.js";
import { en } from "./en.js";

export type EntityResolutionMessages = typeof en;

/** The built-in English dictionary; an app passes partial overrides or its own translation per locale. */
export const entityResolutionMessages = { en };

/** The text of an error code in `messages` (the app's dictionary, or the built-in English one). */
export function getEntityResolutionErrorMessage(code: EntityResolutionErrorCode | "auth.forbidden" | CoreErrorCode, messages: EntityResolutionMessages = en): string {
  return (messages.errors as Record<string, string>)[code] ?? messages.errors["core.unexpected"];
}
