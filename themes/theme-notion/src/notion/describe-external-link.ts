import type { ReactNode } from "react";

import { en } from "../messages/en.js";

/**
 * Where a link that leaves the app goes. `icon`: drawn in place of the theme's external-link icon (a `GitHubIcon` for
 * the forge). `label`: the destination's name, announced as "opens in <label>, new tab". `hint`: the app's own
 * announced text, replacing the built-in copy (`notionMessages.en.externalLink`, or an `ExternalLinkProvider`'s).
 */
export interface ExternalLinkTarget {
  readonly icon?: ReactNode;
  readonly label?: string;
  readonly hint?: string;
}

/** The copy of an external link's hint: `newTab`, and `newTabAt` with a `{destination}` placeholder. */
export interface ExternalLinkMessages {
  readonly newTab: string;
  readonly newTabAt: string;
}

/**
 * The text a screen reader announces after the link's own name: a new tab, and where it goes when known. `messages`
 * is the app's copy (English by default); the target's own `hint` wins over it.
 */
export function describeExternalLink(target: true | ExternalLinkTarget, messages: ExternalLinkMessages = en.externalLink): string {
  if (target === true) return messages.newTab;
  if (target.hint !== undefined) return target.hint;
  if (target.label === undefined) return messages.newTab;
  return messages.newTabAt.replace("{destination}", target.label);
}
