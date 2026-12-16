import type { AdminActionErrorCode } from "../contract.js";
import { en } from "./en.js";

export type EntityResolutionMessages = typeof en;

/** The built-in English dictionary; an app passes partial overrides or its own translation per locale. */
export const entityResolutionMessages = { en };

/** The text of an error code in `messages` (the app's dictionary, or the built-in English one). */
export function getEntityResolutionErrorMessage(code: AdminActionErrorCode, messages: EntityResolutionMessages = en): string {
  return messages.errors[code];
}
