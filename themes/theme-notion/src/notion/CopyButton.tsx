"use client";

import { Check, Copy, CopyX } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps } from "react";

import { cn } from "../lib/utils.js";
import { en as messages } from "../messages/en.js";
import { Button } from "../ui/button.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";

/** How long the button says "Copied" or "Copy failed" before it goes back to "Copy". */
const COPY_BUTTON_RESET_MS = 2000;

/** What became of one press: the value reached the clipboard, or the browser refused it or has no clipboard. */
export type CopyButtonOutcome = "copied" | "failed";

type CopyButtonState = "idle" | CopyButtonOutcome;

export interface CopyButtonProps extends Omit<ComponentProps<typeof Button>, "onClick" | "onCopy" | "children" | "asChild" | "value"> {
  /** The text written to the clipboard. */
  readonly value: string;
  /** The button's text before a copy; the English default is "Copy". */
  readonly label?: string;
  /** The button's text for a moment after a copy; the English default is "Copied". */
  readonly copiedLabel?: string;
  /** The button's text for a moment after a refused copy; the English default is "Copy failed". */
  readonly failedLabel?: string;
  /** Shows only the icon; the current label stays the button's accessible name (`size` defaults to `icon`). */
  readonly isIconOnly?: boolean;
  /** Told after every press, with its outcome (e.g. to show a toast, or to point at the value on a failure). */
  readonly onCopy?: (outcome: CopyButtonOutcome) => void;
  /** Told after the value reached the clipboard (e.g. to count a funnel step). */
  readonly onCopied?: () => void;
}

const STATE_ICONS = { idle: Copy, copied: Check, failed: CopyX } as const;

// Writes the value; false when the page has no clipboard (outside a secure context) or the browser refuses the write
// (a denied permission, the document lost focus).
async function writeToClipboard(value: string): Promise<boolean> {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (clipboard === undefined) return false;
  try {
    await clipboard.writeText(value);
    return true;
  } catch {
    // The refusal is the outcome: the button says so and the value beside it stays selectable by hand.
    return false;
  }
}

// One value to the clipboard: a secondary button with a copy icon that turns into a tick and says "Copied" for two
// seconds once the browser took the text, or into a crossed copy icon and "Copy failed" when it refused, announced
// politely to a screen reader. The value next to it stays selectable by hand. The copy is the app's (`label`,
// `copiedLabel`, `failedLabel`); the value is never part of the button's name. `isIconOnly` keeps the label as
// visually hidden text, so the name and the announcement still follow the state.
export function CopyButton({
  value,
  label = messages.copy.copy,
  copiedLabel = messages.copy.copied,
  failedLabel = messages.copy.failed,
  isIconOnly = false,
  onCopy,
  onCopied,
  variant = "secondary",
  size,
  className,
  type = "button",
  ...props
}: CopyButtonProps) {
  const [state, setState] = useState<CopyButtonState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    const outcome: CopyButtonOutcome = (await writeToClipboard(value)) ? "copied" : "failed";
    setState(outcome);
    onCopy?.(outcome);
    if (outcome === "copied") onCopied?.();
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), COPY_BUTTON_RESET_MS);
  };

  const Icon = STATE_ICONS[state];
  const text = state === "copied" ? copiedLabel : state === "failed" ? failedLabel : label;
  return (
    <Button
      data-slot="copy-button"
      data-copy-state={state}
      data-copied={state === "copied" ? "" : undefined}
      type={type}
      variant={variant}
      size={size ?? (isIconOnly ? "icon" : undefined)}
      className={cn("shrink-0", className)}
      onClick={() => void copy()}
      {...props}
    >
      <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
      <span aria-live="polite" className={isIconOnly ? "sr-only" : undefined}>
        {text}
      </span>
    </Button>
  );
}
