// React components of the admin page, styled through `--sft-*` tokens and overridable through slots. No `next/*`
// imports; rows come prepared from the server.
export { MergeHistory, type MergeHistoryProps, type MergeHistoryRow, type MergeHistorySlot } from "./merge-history.js";
export { ReviewQueue, type AdminAction, type ReviewQueueProps, type ReviewQueueRow, type ReviewQueueSlot, type ReviewSideRow } from "./review-queue.js";
export { SuspiciousList, type SuspiciousListProps, type SuspiciousListSlot, type SuspiciousRow } from "./suspicious-list.js";
