// The Next.js adapter of @softure-ai/mailing: sending (and sending once, through the ledger) on the
// registered configuration, the unsubscribe page with its action, the one-click route, and the admin page of one-to-one
// mail and deliverability with its cancel action (docs/02-module-standard.md §8).
export { unsubscribeAction } from "./actions.js";
export { cancelOutreachAction } from "./admin-actions.js";
export { MailingPage, type MailingPageProps } from "./admin-page.js";
export { getMailingContext } from "./context.js";
export { OutreachPanel, type OutreachPanelAction, type OutreachPanelProps, type OutreachPanelSlot } from "./outreach-panel.js";
export {
  getOutreachStatusFilter,
  toOutreachPanelData,
  type OutreachPanelData,
  type OutreachPanelFilter,
  type OutreachPanelFormat,
  type OutreachPanelInput,
  type OutreachPanelMailbox,
  type OutreachPanelMessage,
  type OutreachPanelReply,
} from "./outreach-panel-rows.js";
export { deliverOnce } from "./deliver-once.js";
export { importDeliveries } from "./import-deliveries.js";
export { getMailingMessages } from "./messages.js";
export { createUnsubscribePage, UnsubscribePage, type UnsubscribeLayoutProps, type UnsubscribePageOptions, type UnsubscribePageProps, type UnsubscribePageSlot } from "./pages.js";
export { previewMail } from "./preview-mail.js";
export { UNSUBSCRIBE_STATUS_PARAM, type UnsubscribeStatus } from "./params.js";
export { getUnsubscribeRoute, postUnsubscribeRoute } from "./route.js";
export { runDeliveries } from "./run-deliveries.js";
export { sendMail } from "./send-mail.js";
export {
  DeliverabilityHealth,
  getDeliverabilityHealth,
  toDeliverabilityHealthRow,
  type DeliverabilityHealthProps,
  type DeliverabilityHealthRow,
  type DeliverabilityHealthSlot,
} from "./deliverability-health.js";
