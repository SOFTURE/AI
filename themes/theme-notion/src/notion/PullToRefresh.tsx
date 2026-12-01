import { ArrowDown, Loader2 } from "lucide-react";

import { cn } from "../lib/utils.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";

/** Where the pull stands, as `usePullToRefresh` in `@softure-ai/pwa/react` reports it. */
export type PullToRefreshPhase = "idle" | "pulling" | "ready" | "refreshing";

export interface PullToRefreshProps {
  /** `phase` from `usePullToRefresh`: nothing is drawn while `idle`. */
  readonly phase: PullToRefreshPhase;
  /** `distance` from `usePullToRefresh`: how far the chip has moved down, in CSS pixels. */
  readonly distance: number;
  /** `thresholdPx` from `usePullToRefresh`: the chip is fully opaque from this distance on. */
  readonly thresholdPx: number;
  /** The status while the pull is short of the threshold. */
  readonly pull: string;
  /** The status once a release would refresh. */
  readonly release: string;
  /** The status while the page refreshes. */
  readonly refreshing: string;
  readonly className?: string;
}

// The chip's own height, which it starts above the top edge by, so a pull of `distance` shows exactly that much of it.
const CHIP_CLASS = "-mt-10 size-10";

// The pull to refresh of an installed app, where the browser has none: a round chip that slides down from the top
// edge (inside the safe-area inset, below a notch) with the finger and fades in until the threshold, an arrow that
// turns up once a release would refresh, and a spinner while the page refreshes. Never in the way of a pointer. The
// phase's copy is a polite status for screen readers (`pwaMessages.en.pullToRefresh` in `@softure-ai/pwa` has the
// English text, keyed like these props).
export function PullToRefresh({ phase, distance, thresholdPx, pull, release, refreshing, className }: PullToRefreshProps) {
  if (phase === "idle") return null;
  const label = phase === "refreshing" ? refreshing : phase === "ready" ? release : pull;
  const opacity = thresholdPx > 0 ? Math.min(distance / thresholdPx, 1) : 1;
  return (
    <div
      data-slot="pull-to-refresh"
      data-phase={phase}
      className={cn("pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center pt-[env(safe-area-inset-top)]", className)}
    >
      <div
        data-slot="pull-to-refresh-chip"
        className={cn(CHIP_CLASS, "flex items-center justify-center rounded-full border border-border bg-popover text-foreground shadow-menu")}
        style={{ transform: `translateY(${distance}px)`, opacity }}
      >
        {phase === "refreshing" ? (
          <Loader2 aria-hidden="true" className="size-5 animate-spin" strokeWidth={ICON_STROKE_WIDTH} />
        ) : (
          <ArrowDown aria-hidden="true" className={cn("size-5 transition-transform", phase === "ready" && "rotate-180")} strokeWidth={ICON_STROKE_WIDTH} />
        )}
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {label}
      </span>
    </div>
  );
}
