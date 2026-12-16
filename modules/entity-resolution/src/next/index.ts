// The Next.js adapter: the admin page, its server actions and the request context.
export { acceptReviewAction, rejectReviewAction, undoMergeAction } from "./actions.js";
export { getAdminRoute, getEntityResolutionContext, getEntityResolutionMessages } from "./context.js";
export { EntityResolutionAdminPage, type EntityResolutionAdminPageProps } from "./pages.js";
