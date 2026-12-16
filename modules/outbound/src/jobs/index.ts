// Jobs handlers for `@softure-ai/jobs`: the app registers both under queues of its own and gives them schedules, e.g.
//
//   jobs({ queues: { "outbound.dispatch": {}, "outbound.sync": {} },
//          schedules: { "outbound.dispatch": { every: "1m" }, "outbound.sync": { every: "5m" } } })
//   export const handlers: JobHandlers = {
//     "outbound.dispatch": defineOutboundDispatchHandler(),
//     "outbound.sync": defineOutboundSyncHandler(),
//   };
//
// A schedule runs once per period however many workers run. A run that stops early (the mailbox is unavailable or
// refuses the sender) still succeeds: the next period tries again, and the queue keeps every message.
import { ok } from "@softure-ai/core";
import { defineJobHandler, type JobHandler } from "@softure-ai/jobs";
import { z } from "zod";
import { dispatchDue } from "../server/dispatch.js";
import { syncReplies } from "../server/sync.js";

const payloadSchema = z.object({ mailbox: z.string().optional() });

type OutboundJobPayload = z.output<typeof payloadSchema>;

/** Sends what is due from every mailbox (or from `payload.mailbox`): at most one message per mailbox and run. */
export function defineOutboundDispatchHandler(): JobHandler<OutboundJobPayload> {
  return defineJobHandler({
    payload: payloadSchema,
    run: async (payload, context) => {
      await dispatchDue(context, payload.mailbox === undefined ? {} : { mailbox: payload.mailbox });
      return ok();
    },
  });
}

/** Reads new replies of every mailbox (or of `payload.mailbox`). */
export function defineOutboundSyncHandler(): JobHandler<OutboundJobPayload> {
  return defineJobHandler({
    payload: payloadSchema,
    run: async (payload, context) => {
      await syncReplies(context, payload.mailbox === undefined ? {} : { mailbox: payload.mailbox });
      return ok();
    },
  });
}
