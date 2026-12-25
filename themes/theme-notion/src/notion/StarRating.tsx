"use client";

import { Star, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";

import { cn } from "../lib/utils.js";
import { en } from "../messages/en.js";
import { Button } from "../ui/button.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";

/**
 * The texts of a star rating; `{value}` stands for the stars given and `{max}` for the most. Built-in English:
 * `notionMessages.en.starRating`.
 */
export interface StarRatingMessages {
  /** The rating read as one image, and the picker's state: "{value} of {max} stars". */
  readonly value: string;
  /** No stars given yet. */
  readonly none: string;
  /** One star of the picker: "{value} of {max} stars". */
  readonly star: string;
  /** The button that takes the stars back to none. */
  readonly clear: string;
}

export interface StarRatingProps {
  /** The stars given, from 1 to `max`; `null`: none yet. A value out of range or not whole is drawn rounded into it. */
  readonly value: number | null;
  /** The most stars; 5 by default. */
  readonly max?: number;
  /** Given: the stars can be picked (a radio group); left out: the rating is shown read only, as one image. */
  readonly onValueChange?: (value: number | null) => void;
  /** With `onValueChange`: a button after the stars takes the rating back to none; off by default. */
  readonly isClearable?: boolean;
  /** `touch`: 44 px targets for a phone's thumb; `default`: the pointer's compact stars. */
  readonly size?: "default" | "touch";
  /** The picker cannot be changed. */
  readonly disabled?: boolean;
  /** The picker's accessible name (e.g. "Your rating"); the read-only image is named by its value alone. */
  readonly label?: string;
  /** The texts to replace; the rest stay English. */
  readonly messages?: Partial<StarRatingMessages>;
  readonly className?: string;
}

const DEFAULT_MAX = 5;

/**
 * Stars from 1 to `max` (#2038). Read only, it is one image a screen reader names by its value ("4 of 5 stars"), sized
 * to sit in a line of text. With `onValueChange` it is a radio group of stars: a click or tap picks one, the arrow keys
 * move the choice, Home and End go to the ends, and the stars up to the hovered one preview it. The given stars are
 * filled in the palette's yellow, the others drawn in the muted text colour, in both themes.
 */
export function StarRating({ value, max = DEFAULT_MAX, onValueChange, isClearable = false, size = "default", disabled = false, label, messages, className }: StarRatingProps) {
  const words = { ...en.starRating, ...messages };
  const most = Math.max(1, Math.round(max));
  const given = clampStars(value, most);
  if (onValueChange === undefined) {
    const name = given === null ? words.none : fillStars(words.value, given, most);
    return (
      <span data-slot="star-rating" data-value={given ?? undefined} role="img" aria-label={name} className={cn("inline-flex items-center gap-0.5 align-middle", className)}>
        {listStars(most).map((star) => (
          <StarIcon key={star} isFilled={given !== null && star <= given} className="size-4" />
        ))}
      </span>
    );
  }
  return (
    <StarPicker
      given={given}
      most={most}
      onValueChange={onValueChange}
      isClearable={isClearable}
      isTouch={size === "touch"}
      disabled={disabled}
      label={label}
      words={words}
      className={className}
    />
  );
}

interface StarPickerProps {
  readonly given: number | null;
  readonly most: number;
  readonly onValueChange: (value: number | null) => void;
  readonly isClearable: boolean;
  readonly isTouch: boolean;
  readonly disabled: boolean;
  readonly label: string | undefined;
  readonly words: StarRatingMessages;
  readonly className: string | undefined;
}

function StarPicker({ given, most, onValueChange, isClearable, isTouch, disabled, label, words, className }: StarPickerProps) {
  const [previewed, setPreviewed] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = previewed ?? given;
  // One star is in the tab order: the given one, else the first (the radio group's roving focus).
  const focusable = given ?? 1;
  const pick = (star: number): void => {
    onValueChange(star);
    buttons.current[star - 1]?.focus();
  };
  const moveByKey = (event: KeyboardEvent<HTMLButtonElement>, star: number): void => {
    const next = findKeyTarget(event.key, star, most);
    if (next === null) return;
    event.preventDefault();
    pick(next);
  };
  return (
    <span
      data-slot="star-rating"
      data-value={given ?? undefined}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cn("inline-flex items-center", isTouch ? "gap-0" : "gap-0.5", className)}
      onPointerLeave={() => setPreviewed(null)}
    >
      {listStars(most).map((star) => (
        <button
          key={star}
          ref={(button) => {
            buttons.current[star - 1] = button;
          }}
          type="button"
          role="radio"
          data-slot="star-rating-star"
          data-star={star}
          aria-checked={given === star}
          aria-label={fillStars(words.star, star, most)}
          tabIndex={star === focusable ? 0 : -1}
          disabled={disabled}
          className={cn(
            "inline-flex items-center justify-center rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
            isTouch ? "size-touch-target" : "size-6",
          )}
          onClick={() => pick(star)}
          onKeyDown={(event) => moveByKey(event, star)}
          onPointerEnter={() => setPreviewed(star)}
          onFocus={() => setPreviewed(null)}
        >
          <StarIcon isFilled={shown !== null && star <= shown} className={isTouch ? "size-6" : "size-4"} />
        </button>
      ))}
      {isClearable && given !== null ? (
        <Button
          type="button"
          variant="ghost"
          size={isTouch ? "icon-touch" : "icon-sm"}
          data-slot="star-rating-clear"
          aria-label={words.clear}
          title={words.clear}
          disabled={disabled}
          className="text-muted-foreground"
          onClick={() => {
            onValueChange(null);
            buttons.current[0]?.focus();
          }}
        >
          <X aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
        </Button>
      ) : null}
    </span>
  );
}

function StarIcon({ isFilled, className }: { readonly isFilled: boolean; readonly className: string }) {
  return (
    <Star
      aria-hidden="true"
      data-filled={isFilled || undefined}
      strokeWidth={ICON_STROKE_WIDTH}
      className={cn("shrink-0", isFilled ? "fill-yellow text-yellow" : "text-muted-foreground", className)}
    />
  );
}

/** The star a key moves the choice to; `null`: a key the picker leaves alone. */
function findKeyTarget(key: string, star: number, most: number): number | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(most, star + 1);
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(1, star - 1);
    case "Home":
      return 1;
    case "End":
      return most;
    default:
      return null;
  }
}

/** A value drawn inside 1 to `most`, rounded; `null` (or not a finite number): none. */
function clampStars(value: number | null, most: number): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.min(most, Math.max(1, Math.round(value)));
}

function listStars(most: number): number[] {
  return Array.from({ length: most }, (_, index) => index + 1);
}

function fillStars(template: string, value: number, most: number): string {
  return template.replaceAll("{value}", String(value)).replaceAll("{max}", String(most));
}
