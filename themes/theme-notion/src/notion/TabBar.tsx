"use client";

import { Circle, CircleCheck, CircleX, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ElementType, type ReactNode, type RefObject } from "react";

import { cn } from "../lib/utils.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import { TONE_TEXT } from "./tones.js";

// What a tab's status means: fine, needs a look, failing, or nothing to say.
export type TabBarStatusTone = "success" | "warning" | "danger" | "neutral";

export interface TabBarStatus {
  readonly tone: TabBarStatusTone;
  // Read by a screen reader after the tab's label and count ("ASYSTENT, all current"); the mark itself is hidden.
  readonly label: string;
}

export interface TabBarItem<Key extends string> {
  // Kept on the link as `data-tab`.
  readonly key: Key;
  readonly label: string;
  readonly href: string;
  // Drawn before the label; the caller hides it from assistive technology.
  readonly icon?: ReactNode;
  // Drawn after the label, 0 included.
  readonly count?: number;
  // A small mark after the label and the count in the tone's colour, its label in the tab's accessible name.
  readonly status?: TabBarStatus;
  // The link's native tooltip (`title`), e.g. the full name behind a short label (`owner/APP` for `APP`).
  readonly title?: string;
}

// The element for every tab (a router's link, e.g. `next/link`): it renders an `a` and passes these props through.
export type TabBarLinkComponent = ElementType<{
  href: string;
  className?: string;
  children?: ReactNode;
  title?: string;
  "data-tab"?: string;
  "data-size"?: string;
  "aria-current"?: "page";
}>;

export interface TabBarProps<Key extends string> {
  // The nav's accessible name.
  readonly label: string;
  readonly tabs: readonly TabBarItem<Key>[];
  // The shown tab; `null` when none is chosen yet: no tab is marked current and the strip does not scroll.
  readonly current: Key | null;
  // "sub" draws a strip nested under another as subordinate: no full-width border, smaller tabs, the current one a
  // filled pill instead of the underline.
  readonly level?: "top" | "sub";
  // "touch" draws every tab at least the touch target (44 x 44 px) for a phone view; the default keeps the control's height.
  readonly size?: "default" | "touch";
  // Added to every tab's link after the size, so one breakpoint class brings the pointer size back on a desktop
  // (`size="touch" tabClassName="md:h-control-height md:min-w-0"`).
  readonly tabClassName?: string;
  // The element for every tab, so a tab click is a client navigation in a router app; a plain `a` by default.
  readonly linkComponent?: TabBarLinkComponent;
}

const TAB_CLASS =
  "relative inline-flex h-control-height items-center gap-1.5 rounded-md px-2 text-ui-medium whitespace-nowrap text-muted-foreground transition-colors duration-120 after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:bg-foreground after:opacity-0 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:text-foreground aria-[current=page]:after:opacity-100 [&_svg]:size-4 [&_svg]:shrink-0";

const SUB_TAB_CLASS =
  "relative inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-ui whitespace-nowrap text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-accent aria-[current=page]:text-foreground [&_svg]:size-3.5 [&_svg]:shrink-0";

const TOUCH_TAB_CLASS = "h-touch-target min-w-touch-target justify-center px-3";

// Static fades (no motion, so nothing to drop under prefers-reduced-motion) on each edge that hides tabs.
const NAV_CLASS =
  "overflow-x-auto border-b border-border data-overflow-start:mask-l-from-[calc(100%---spacing(8))] data-overflow-end:mask-r-from-[calc(100%---spacing(8))]";

// The same strip without its own border, for a strip nested under another.
const SUB_NAV_CLASS =
  "overflow-x-auto data-overflow-start:mask-l-from-[calc(100%---spacing(8))] data-overflow-end:mask-r-from-[calc(100%---spacing(8))]";

// The mark per tone: the shapes and colours of `ResultBadge`, so a state reads alike across the theme.
const STATUS_ICONS: Readonly<Record<TabBarStatusTone, LucideIcon>> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  neutral: Circle,
};

const STATUS_TEXT: Readonly<Record<TabBarStatusTone, string>> = {
  success: TONE_TEXT.success,
  warning: TONE_TEXT.warning,
  danger: TONE_TEXT.danger,
  neutral: TONE_TEXT.muted,
};

// The mark is hidden from assistive technology; the label follows as hidden text. `size-3.5!` beats the tab's
// `[&_svg]:size-4`.
function TabStatusMark({ status }: { readonly status: TabBarStatus }) {
  const Icon = STATUS_ICONS[status.tone];
  return (
    <>
      <span aria-hidden="true" data-slot="tab-bar-status" data-tone={status.tone} className={cn("inline-flex", STATUS_TEXT[status.tone])}>
        <Icon strokeWidth={ICON_STROKE_WIDTH} className="size-3.5!" />
      </span>
      <span data-slot="tab-bar-status-label" className="sr-only">
        {`, ${status.label}`}
      </span>
    </>
  );
}

// Marks each edge that hides tabs (`data-overflow-start`, `data-overflow-end`); a pixel of rounding is not overflow.
function markOverflowEdges(strip: HTMLElement) {
  strip.toggleAttribute("data-overflow-start", strip.scrollLeft > 1);
  strip.toggleAttribute("data-overflow-end", strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1);
}

// The edge fade's width (`--spacing(8)` in NAV_CLASS): the current tab keeps this much room, so no fade covers it.
const FADE_WIDTH_PX = 32;

// Scrolls the strip itself (never the page) just far enough that the current tab is whole and clear of the fades.
function scrollTabIntoStrip(strip: HTMLElement, current: string) {
  const link = [...strip.querySelectorAll<HTMLElement>("a[data-tab]")].find((candidate) => candidate.dataset["tab"] === current);
  if (link === undefined) return;
  const linkBox = link.getBoundingClientRect();
  const start = linkBox.left - strip.getBoundingClientRect().left + strip.scrollLeft;
  const end = start + linkBox.width;
  const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
  if (start < strip.scrollLeft) strip.scrollLeft = Math.max(0, start - FADE_WIDTH_PX);
  else if (end > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = Math.min(maxScroll, end + FADE_WIDTH_PX - strip.clientWidth);
}

// Keeps the current tab in view (on mount and when it changes) and the overflow marks in step (on scroll and resize).
function useStripScroll(strip: RefObject<HTMLElement | null>, current: string | null) {
  useEffect(() => {
    const element = strip.current;
    if (element === null) return;
    const markEdges = () => markOverflowEdges(element);
    element.addEventListener("scroll", markEdges, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(markEdges);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", markEdges);
      observer?.disconnect();
    };
  }, [strip]);

  useEffect(() => {
    const element = strip.current;
    if (element === null) return;
    if (current !== null) scrollTabIntoStrip(element, current);
    markOverflowEdges(element);
  }, [strip, current]);
}

// A screen's tabs as line tabs where each tab is a link, so the shown tab lives in the address and survives a reload.
export function TabBar<Key extends string>({
  label,
  tabs,
  current,
  level = "top",
  size = "default",
  tabClassName,
  linkComponent: Link = "a",
}: TabBarProps<Key>) {
  const isSub = level === "sub";
  const linkClass = cn(isSub ? SUB_TAB_CLASS : TAB_CLASS, size === "touch" && TOUCH_TAB_CLASS, tabClassName);
  const stripRef = useRef<HTMLElement | null>(null);
  useStripScroll(stripRef, current);
  return (
    <nav
      ref={stripRef}
      aria-label={label}
      data-slot="tab-bar"
      data-level={isSub ? "sub" : undefined}
      className={isSub ? SUB_NAV_CLASS : NAV_CLASS}
    >
      <ul className="flex gap-1 pb-1">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              className={linkClass}
              title={tab.title}
              data-tab={tab.key}
              data-size={size === "touch" ? "touch" : undefined}
              aria-current={tab.key === current ? "page" : undefined}
            >
              {tab.icon}
              {tab.label}
              {tab.count === undefined ? null : (
                <span data-slot="tab-bar-count" className="rounded-xs bg-accent px-1 text-small text-muted-foreground tabular-nums">
                  {tab.count}
                </span>
              )}
              {tab.status === undefined ? null : <TabStatusMark status={tab.status} />}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
