// Server-only logic of the outbound module: queueing, dispatch, reply sync, reads and erasure. Every function takes
// the module context (`{ db, clock, config }`) and never reads request scope.
export { cancelMessage, queueMessage, type QueuedMessage, type QueueMessageInput, type QueueMessageResult } from "./queue.js";
export { dispatchDue, getSendBudget, type MailboxDispatch, type SendBudget } from "./dispatch.js";
export { checkOutboundTables } from "./health.js";
export { findMailbox, getOutboundOptions } from "./options.js";
export { syncReplies, type MailboxSync } from "./sync.js";
export { eraseRecipient, exportRecipientData, type RecipientData } from "./recipients.js";
export { getMailboxOverview, type MailboxOverview } from "./overview.js";
