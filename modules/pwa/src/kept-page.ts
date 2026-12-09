/**
 * The `Server-Timing` entry the service worker puts on a page it answered from its kept copy when the installed app
 * opens (`openInstalledAppFromKeptPage`); the page reads it from its navigation's timing (`takeKeptNavigation`) and
 * refreshes its data in place. The worker writes the same text out, since it imports nothing.
 */
export const KEPT_PAGE_TIMING = "kept-page";

/** The message a page that runs as the installed app posts to the worker. */
export const INSTALLED_APP_MESSAGE = { type: "installed-app" } as const;
