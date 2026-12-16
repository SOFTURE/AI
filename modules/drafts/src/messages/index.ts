import type { ErrorCode } from "@softure-ai/core";
import { en } from "./en.js";

/** The built-in English dictionary; an app passes partial overrides or its own translation per locale. */
export const draftsMessages = { en };

export type DraftsMessages = typeof en;

/** The copy of an error code: the module's codes, then whatever the app added (`auth.forbidden`), then a generic line. */
export function getDraftsErrorMessage(messages: DraftsMessages, code: ErrorCode): string {
  const known = Object.hasOwn(messages.errors, code) ? messages.errors[code] : undefined;
  return known ?? messages.errors.unknown ?? code;
}

/** The label of a kind: the app's copy, else the kind's name. */
export function getKindLabel(messages: DraftsMessages, kind: string): string {
  return (Object.hasOwn(messages.kinds, kind) ? messages.kinds[kind] : undefined) ?? kind;
}
