// The crawler options of the running app, read from the configuration in the module context.
import { getModule, type SoftureConfig } from "@softure-ai/core";
import type { CrawlerOptions } from "../options.js";

const MODULE_ID = "crawler";

/** The enabled module. Throws when the app did not enable it: calling its functions then is a bug. */
export function getCrawlerModule(config: SoftureConfig) {
  const module = getModule(config, MODULE_ID);
  if (module === undefined) {
    throw new Error("@softure-ai/crawler: the module is not enabled; add crawler() to modules in softure.config.ts");
  }
  return module;
}

export function getCrawlerOptions(config: SoftureConfig): CrawlerOptions {
  // The module factory parsed these options with crawlerOptionsSchema.
  return getCrawlerModule(config).options as CrawlerOptions;
}

/** The admin page's path after the app's override (`crawler({ routes: { panel } })`). */
export function getCrawlerPanelRoute(config: SoftureConfig): string {
  const { panel } = getCrawlerModule(config).routes;
  // The manifest declares it, so a missing one means a broken module definition.
  if (panel === undefined) throw new Error("@softure-ai/crawler: the panel route is missing from the module manifest");
  return panel;
}
