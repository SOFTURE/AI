// The checks on a state address and a part name before they reach the table, whose columns have the same limits.
import { isCalendarDay } from "@softure-ai/core";

export const MAX_OWNER_ID_LENGTH = 200;
export const MAX_STATE_KEY_LENGTH = 500;
export const MAX_PART_LENGTH = 200;
/** The app's fingerprint; the stored build adds the V8 version to it. */
export const MAX_BUILD_LENGTH = 250;

/** A state address as core's keyed result cache hands it to its store (`StateAddress` of `@softure-ai/core`). */
export interface DerivedResultAddress {
  /** The state's name, such as a `contentHash` of everything its parts are computed from. */
  readonly key: string;
  /** Whose state it is; absent is the owner `""`, results shared by the whole app. */
  readonly owner?: string;
  /** The calendar day (`YYYY-MM-DD`) the state belongs to, kept for pruning; anything else is stored as no day. */
  readonly day?: string;
}

/** The row address of a state, or null when a value is too long or empty for the table. */
export interface RowAddress {
  readonly ownerId: string;
  readonly state: string;
  readonly day: string | null;
}

export function toRowAddress(address: DerivedResultAddress): RowAddress | null {
  const ownerId = address.owner ?? "";
  if (ownerId.length > MAX_OWNER_ID_LENGTH) return null;
  if (address.key.length === 0 || address.key.length > MAX_STATE_KEY_LENGTH) return null;
  return { ownerId, state: address.key, day: isCalendarDay(address.day) ? address.day : null };
}

export function isPartName(part: string): boolean {
  return part.length > 0 && part.length <= MAX_PART_LENGTH;
}
