"use client";

import type { ComponentProps, ReactElement } from "react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip.js";

export interface SidebarMenuTooltipProps {
  /** The menu button the label belongs to. */
  readonly children: ReactElement;
  /** The label's props; `hidden` while the sidebar shows its own labels. */
  readonly content: ComponentProps<typeof TooltipContent>;
}

/**
 * The label of a collapsed sidebar's menu button. Loaded by `sidebar-tooltip-store.ts` when a sidebar first folds to
 * icons on a desk, so a page whose sidebar stays open sends neither the tooltip nor its positioning library. It
 * opens at once, as the sidebar's own provider made it before.
 */
export function SidebarMenuTooltip({ children, content }: SidebarMenuTooltipProps) {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side="right" align="center" {...content} />
      </Tooltip>
    </TooltipProvider>
  );
}
