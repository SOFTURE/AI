// The Next.js adapter: the inbox and draft pages, the draft view's server actions, the counts route, and the
// mapping from drafts to what the pages render.
export { approveDraftAction, editDraftAction, rejectDraftAction, reviseDraftAction } from "./actions.js";
export { getDraftsContext } from "./context.js";
export { draftCountsRoute } from "./counts-route.js";
export { DraftPage, DraftsPage, type DraftPageProps, type DraftsPageProps } from "./pages.js";
export { getDraftHref, toDraftsInboxCounters, toDraftsInboxRows, toDraftView, type DraftsViewOptions } from "./view.js";
