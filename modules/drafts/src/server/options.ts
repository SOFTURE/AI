// The drafts options, copy and routes of the running app, read from the configuration in the module context.
import { getModule, selectMessages, type ModuleContext, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { MODULE_ID } from "../index.js";
import type { DraftsMessages } from "../messages/index.js";
import type { DraftsOptions } from "../options.js";
import type { WorkingDayCalendar } from "../working-days.js";

/** `{ db, clock, config }`; `db` may be an open transaction, so a draft is written with the caller's own change. */
export type DraftsContext = ModuleContext<Queryable>;

/** The enabled module. Throws when the app did not enable it: calling its functions then is a bug. */
export function getDraftsModule(config: SoftureConfig) {
  const module = getModule(config, MODULE_ID);
  if (module === undefined) {
    throw new Error("@softure-ai/drafts: the module is not enabled; add drafts({ llm, kinds, onApproved }) to modules in softure.config.ts");
  }
  return module;
}

export function getDraftsOptions(config: SoftureConfig): DraftsOptions {
  // The module factory parsed these options with draftsOptionsSchema.
  return getDraftsModule(config).options as DraftsOptions;
}

/** The module's copy in the app's locale, with the app's overrides applied. */
export function getDraftsMessages(config: SoftureConfig): DraftsMessages {
  // The module factory merged the dictionaries; their shape is the module's own.
  return selectMessages(getDraftsModule(config).messages, config.locale) as DraftsMessages;
}

/** The module's routes after the app's overrides (`drafts({ routes: { inbox } })`). */
export function getDraftsRoutes(config: SoftureConfig): { readonly inbox: string; readonly counts: string } {
  const { inbox, counts } = getDraftsModule(config).routes;
  // The manifest declares both routes, so a missing one means a broken module definition.
  if (inbox === undefined || counts === undefined) throw new Error("@softure-ai/drafts: a route is missing from the module manifest");
  return { inbox, counts };
}

/** The working-day calendar with its time zone resolved: the option's, else the app's. */
export function getWorkingDayCalendar(config: SoftureConfig): WorkingDayCalendar {
  const { workingDays } = getDraftsOptions(config);
  return { timeZone: workingDays.timeZone ?? config.timezone, weekend: workingDays.weekend, holidays: workingDays.holidays };
}
