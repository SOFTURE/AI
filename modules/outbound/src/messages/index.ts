import type { OutboundErrorCode } from "../contract.js";
import { en } from "./en.js";

/** The built-in English dictionary; an app passes partial overrides or its own translation per locale. */
export const outboundMessages = { en };

export type OutboundMessages = typeof en;

/** The message for an error code in a dictionary. */
export function getOutboundErrorMessage(messages: OutboundMessages, code: OutboundErrorCode): string {
  return messages.errors[code];
}
