import { selectMessages, type SoftureConfig } from "@softure-ai/core";
import type { CrawlerMessages } from "../messages/index.js";
import { getCrawlerModule } from "../server/options.js";

/** The module's copy in the app's locale, with the app's overrides applied. */
export function getCrawlerMessages(config: SoftureConfig): CrawlerMessages {
  // The module factory merged the dictionaries; their shape is the module's own.
  return selectMessages(getCrawlerModule(config).messages, config.locale) as CrawlerMessages;
}
