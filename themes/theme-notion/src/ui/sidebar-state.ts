/**
 * The sidebar's kept state, readable on the server. A plain module, not a client one: a Server Component reads the
 * cookie with these and passes `defaultOpen` to `SidebarProvider`, so the first render shows the menu as the user left
 * it, with no flash of the expanded menu.
 */

/** The cookie `SidebarProvider` writes when the user folds or unfolds the menu (`true` or `false`). */
export const SIDEBAR_STATE_COOKIE = "sidebar_state";

/** How long the cookie keeps the choice, in seconds: 400 days, the longest a browser keeps a cookie. */
export const SIDEBAR_STATE_MAX_AGE = 60 * 60 * 24 * 400;

/**
 * Turns the kept cookie value into `SidebarProvider`'s `defaultOpen`: only `"false"` folds the menu, so a missing or
 * unknown value keeps it open.
 */
export function readSidebarDefaultOpen(value: string | undefined): boolean {
  return value !== "false";
}
