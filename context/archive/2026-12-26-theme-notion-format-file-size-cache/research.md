# Research: theme-notion-format-file-size-cache

## Findings
- `src/notion/format-file-size.ts` constructs `new Intl.NumberFormat(locale, options)` on each call: one options shape
  for bytes (`unit: "byte"`, `unitDisplay: "long"`) and one per larger unit (`kilobyte`..`terabyte`, `unitDisplay:
  "short"`, `maximumFractionDigits: 1`). The options depend only on the unit, so the key `locale` + `unit` is enough.
- Callers: `Upload.tsx` (client file rows), `Document.tsx`, the root export. The module is shared by server and client
  code; a module-level `Map` is safe in both (formatters are immutable, no request data in them).
- An invalid locale makes the constructor throw `RangeError`; nothing would be cached then, so that behaviour stays.
- Distinct keys are bounded by the locales an app passes (a handful) times five units, so the map needs no eviction.
- Tests: `tests/notion/Upload.test.tsx` covers the output (`describe("formatFileSize")`). `vi.spyOn(Intl,
  "NumberFormat")` keeps the real class and counts `new` calls, which is what the guard test needs.

## Conclusion
A module-level `Map<string, Intl.NumberFormat>` keyed `${locale}\u0000${unit}` with a `getFormatter(locale, unit)`
helper; a test that formats 1,000 sizes across all units for two locales and expects exactly one construction per
locale and unit used, on a freshly imported module.
