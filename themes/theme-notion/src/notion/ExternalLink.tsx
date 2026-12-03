import { ExternalLink as ExternalLinkIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../lib/utils.js";
import { en } from "../messages/en.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";

/** The `rel` of a link that leaves the app: the destination learns nothing about the page it came from. */
export const EXTERNAL_LINK_REL = "noreferrer";

/**
 * Where a link that leaves the app goes. `icon`: drawn in place of the theme's external-link icon (a `GitHubIcon` for
 * the forge). `label`: the destination's name, announced as "opens in <label>, new tab". `hint`: the app's own
 * announced text, replacing the built-in copy (`notionMessages.en.externalLink`).
 */
export interface ExternalLinkTarget {
  readonly icon?: ReactNode;
  readonly label?: string;
  readonly hint?: string;
}

/** The text a screen reader announces after the link's own name: a new tab, and where it goes when known. */
export function describeExternalLink(target: true | ExternalLinkTarget): string {
  if (target === true) return en.externalLink.newTab;
  if (target.hint !== undefined) return target.hint;
  if (target.label === undefined) return en.externalLink.newTab;
  return en.externalLink.newTabAt.replace("{destination}", target.label);
}

/** The icon an external link draws: the app's own, or the theme's box with an arrow at the given size. */
export function drawExternalLinkIcon(target: true | ExternalLinkTarget, className: string): ReactNode {
  const icon = target === true ? undefined : target.icon;
  return icon ?? <ExternalLinkIcon strokeWidth={ICON_STROKE_WIDTH} className={className} />;
}

export type GitHubIconProps = Omit<ComponentProps<"svg">, "children">;

/**
 * The GitHub mark (Octicons `mark-github`, MIT), monochrome in `currentColor` and sized like a lucide icon (24 px;
 * size it with `className`, e.g. `size-4`). lucide dropped brand icons, so forge links take this one. Hidden from
 * assistive tech: the link it sits in names the destination.
 */
export function GitHubIcon({ className, ...props }: GitHubIconProps) {
  return (
    <svg
      data-slot="github-icon"
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn(className, "shrink-0")}
      {...props}
    >
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}

export type ExternalTextLinkProps = Omit<ComponentProps<"a">, "target" | "rel"> & ExternalLinkTarget;

/**
 * A text link that leaves the app: opens in a new tab without a referrer, draws the external-link icon (or `icon`,
 * such as a `GitHubIcon`) after its text in the muted colour, and tells assistive tech where it goes. Looks like a
 * `ListEntry` with `external`, so a text link and a row link to the forge read the same.
 */
export function ExternalTextLink({ icon, label, hint, className, children, ...props }: ExternalTextLinkProps) {
  const target: ExternalLinkTarget = { icon, label, hint };
  return (
    <a
      data-slot="external-text-link"
      target="_blank"
      rel={EXTERNAL_LINK_REL}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm text-foreground underline decoration-border underline-offset-2 outline-none transition-colors hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      {children}
      <span data-slot="external-text-link-icon" aria-hidden="true" className="inline-flex shrink-0 text-muted-foreground *:size-3.5">
        {drawExternalLinkIcon(target, "size-3.5")}
      </span>
      <span className="sr-only"> ({describeExternalLink(target)})</span>
    </a>
  );
}
