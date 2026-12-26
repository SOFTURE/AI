// A plain module (no "use client"), so a Server Component can call the formatter (issue #1005).
const SIZE_UNITS = ["kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

type SizeUnit = "byte" | (typeof SIZE_UNITS)[number];

// Building an Intl.NumberFormat costs about 1 ms in a browser, formatting with one costs almost nothing, so each
// locale and unit gets one formatter for the life of the module (issue #2115). Keys stay few: the app's locales
// times five units. A formatter holds no request data, so sharing it across server requests is safe.
const FORMATTERS = new Map<string, Intl.NumberFormat>();

function getFormatter(locale: string, unit: SizeUnit): Intl.NumberFormat {
  const key = `${locale}\u0000${unit}`;
  const cached = FORMATTERS.get(key);
  if (cached !== undefined) return cached;
  // Bytes in full ("820 bytes"): the short form of the unit is the bare word "byte" in English.
  const formatter =
    unit === "byte"
      ? new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" })
      : new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 });
  FORMATTERS.set(key, formatter);
  return formatter;
}

/** A file size for people, in decimal steps (1 kB = 1000 bytes), written by the locale: `formatFileSize(1500)` is "1.5 kB". Safe on the server. */
export function formatFileSize(bytes: number, locale = "en"): string {
  const size = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  if (size < 1000) return getFormatter(locale, "byte").format(Math.round(size));
  let value = size / 1000;
  let unit = 0;
  while (value >= 1000 && unit < SIZE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  // The loop keeps `unit` inside the list, so the fallback is never taken.
  return getFormatter(locale, SIZE_UNITS[unit] ?? "terabyte").format(value);
}
