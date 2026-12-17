// The jobs adapter of @softure-ai/mailing: deliveries sent by the @softure-ai/jobs worker, with retries, and the
// one-to-one dispatcher and reply sync as job handlers (an optional peer dependency; only apps that import this entry
// need it).
export {
  defineDeliveryJobHandler,
  enqueueDelivery,
  getDeliveryJobResult,
  type DeliveryJobContext,
  type DeliveryJobErrorCode,
  type DeliveryJobHandlerOptions,
  type DeliveryJobResult,
  type EnqueueDeliveryInput,
} from "./delivery-job.js";
export { DELIVERABILITY_QUEUE, defineDeliverabilityJobHandler, deliverabilityJobSchedules } from "./deliverability-job.js";
export {
  defineOutreachDispatchHandler,
  defineOutreachSyncHandler,
  getReplySyncSource,
  syncOutreachReplies,
  type OutreachSync,
} from "./outreach-jobs.js";
