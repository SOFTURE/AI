// The outbound options of the running app, read from the configuration.
import { getModule, type SoftureConfig } from "@softure-ai/core";
import type { MailboxOptions, OutboundOptions } from "../options.js";

const MODULE_ID = "outbound";

/** The module's options. Throws when the app did not enable it: sending then is a bug. */
export function getOutboundOptions(config: SoftureConfig): OutboundOptions {
  const module = getModule(config, MODULE_ID);
  if (module === undefined) {
    throw new Error("@softure-ai/outbound: the module is not enabled; add outbound({ ... }) to modules in softure.config.ts");
  }
  // The module factory parsed these options with outboundOptionsSchema.
  return module.options as OutboundOptions;
}

/** The mailbox with that id, or `undefined`. */
export function findMailbox(config: SoftureConfig, mailboxId: string): MailboxOptions | undefined {
  return getOutboundOptions(config).mailboxes.find((mailbox) => mailbox.id === mailboxId);
}
