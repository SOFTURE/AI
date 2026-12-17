// The deliverability refresh as a scheduled job: DNS, blocklists, rates and DMARC every few hours, with alerts on a
// check that turns bad. Spread the schedule into `jobs({ schedules })` and register the handler for its queue.
import { ok, type Ok } from "@softure-ai/core";
import { defineJobHandler, type JobHandler, type JobSchedulesInput } from "@softure-ai/jobs";
import { z } from "zod";
import { refreshDeliverability, type RefreshDeliverabilityOptions } from "../deliverability/refresh.js";

/** The queue of the refresh. */
export const DELIVERABILITY_QUEUE = "mailing.deliverability";

/** `jobs({ schedules: { ...deliverabilityJobSchedules } })`: a refresh every 6 hours. */
export const deliverabilityJobSchedules = {
  [DELIVERABILITY_QUEUE]: { every: "6h" },
} satisfies JobSchedulesInput;

/**
 * The handler of `mailing.deliverability`: `handlers: { [DELIVERABILITY_QUEUE]: defineDeliverabilityJobHandler({
 * dns: GOOGLE_WORKSPACE_DNS, onDeliverabilityAlert }) }`. A failing alert hook or database fails the job, and the
 * jobs worker retries it.
 */
export function defineDeliverabilityJobHandler(options: RefreshDeliverabilityOptions = {}): JobHandler<Record<string, never>> {
  return defineJobHandler({
    payload: z.object({}),
    run: async (_payload, context): Promise<Ok<undefined>> => {
      await refreshDeliverability(context, options);
      return ok();
    },
  });
}
