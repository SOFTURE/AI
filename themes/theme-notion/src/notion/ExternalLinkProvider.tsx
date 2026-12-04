"use client";

import { createContext, useContext, type ReactNode } from "react";

import { en } from "../messages/en.js";

import { describeExternalLink, type ExternalLinkMessages } from "./describe-external-link.js";

const ExternalLinkMessagesContext = createContext<ExternalLinkMessages>(en.externalLink);

export interface ExternalLinkProviderProps {
  /** The app's copy of the hint: `newTab`, and `newTabAt` with `{destination}`. A text left out stays English. */
  readonly messages: Partial<ExternalLinkMessages>;
  readonly children?: ReactNode;
}

/**
 * Sets the announced hint of every `ExternalTextLink` and `ListEntry` with `external` below it, so an app in another
 * locale passes its translation once instead of a `hint` on every link. A link's own `hint` still wins.
 */
export function ExternalLinkProvider({ messages, children }: ExternalLinkProviderProps) {
  const parent = useContext(ExternalLinkMessagesContext);
  return <ExternalLinkMessagesContext value={{ ...parent, ...messages }}>{children}</ExternalLinkMessagesContext>;
}

export interface ExternalLinkHintProps {
  readonly label?: string;
  readonly hint?: string;
}

/**
 * The visually hidden hint after an external link's name, in brackets, in the copy of the nearest
 * `ExternalLinkProvider` (English without one). A client island, so the links that render it stay server-safe.
 */
export function ExternalLinkHint({ label, hint }: ExternalLinkHintProps) {
  const messages = useContext(ExternalLinkMessagesContext);
  return <span className="sr-only"> ({describeExternalLink({ label, hint }, messages)})</span>;
}
