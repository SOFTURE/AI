import type { CSSProperties } from "react";

// Server-safe: a hidden spacer that holds the height of the rows a list has not drawn yet (`useFirstRows`), so
// nothing under the list moves when they arrive. The count travels as the CSS variable `--sft-pending-rows`; the row
// height is the caller's token.

export interface PendingRowsProps {
  /** How many rows are still to come; nothing is rendered for 0 or less. */
  readonly count: number;
  /** The height of one row as a CSS length, the caller's token (e.g. `var(--app-row-height)`), gaps included. */
  readonly rowHeight: string;
  /** `li` when the spacer sits in a list; `div` by default. */
  readonly as?: "div" | "li";
  readonly className?: string;
}

/** Holds the height of `count` rows, hidden from assistive technology. */
export function PendingRows({ count, rowHeight, as: Element = "div", className }: PendingRowsProps) {
  if (!(count > 0)) {
    return null;
  }
  const style = {
    "--sft-pending-rows": Math.floor(count),
    height: `calc(var(--sft-pending-rows) * ${rowHeight})`,
  } as CSSProperties;
  return <Element data-slot="pending-rows" aria-hidden="true" className={className} style={style} />;
}
