import tzLookup from "@photostructure/tz-lookup";

import type { FootagePosition } from "./recording.js";

/**
 * The local time of a position, for footage whose file kept only UTC (a transcode, an upload that lost its tags): the
 * IANA time zone at the position (`@photostructure/tz-lookup`, offline, coarse near borders and at sea) and that zone's
 * offset at an instant, daylight saving included.
 */

/** The IANA time zone at a position (`Asia/Bangkok`); null for a position out of range. */
export function findTimeZone(position: Pick<FootagePosition, "latitude" | "longitude">): string | null {
  try {
    return tzLookup(position.latitude, position.longitude);
  } catch {
    // The lookup throws only for a latitude or longitude out of range or not a number: no zone there.
    return null;
  }
}

const OFFSET_PATTERN = /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/;

/** Minutes east of UTC of `timeZone` at `instant` (`420` for Asia/Bangkok); null for an unknown zone or an invalid date. */
export function getUtcOffsetMinutes(timeZone: string, instant: Date): number | null {
  if (Number.isNaN(instant.getTime())) return null;
  let name: string | undefined;
  try {
    name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(instant).find((part) => part.type === "timeZoneName")?.value;
  } catch {
    // Intl throws a RangeError for a zone it does not know.
    return null;
  }
  return readGmtOffset(name);
}

/** Minutes east of UTC in an Intl `longOffset` name (`GMT+05:30`, `GMT-5`, `GMT`); null for any other text. */
export function readGmtOffset(name: string | undefined): number | null {
  const match = OFFSET_PATTERN.exec(name ?? "");
  if (match === null) return null;
  if (match[1] === undefined) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? "0");
  return match[1] === "-" ? -minutes : minutes;
}

/** The offset at a position at an instant: its zone's, or null when the position has none. */
export function getPositionUtcOffset(position: Pick<FootagePosition, "latitude" | "longitude">, instant: Date): number | null {
  const zone = findTimeZone(position);
  return zone === null ? null : getUtcOffsetMinutes(zone, instant);
}
