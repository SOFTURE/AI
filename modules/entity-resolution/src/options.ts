// The options an app passes to `entityResolution({ ... })` in softure.config.ts, parsed at startup.
import { z } from "zod";
import { BUILT_IN_KEY_TYPES, CALLING_CODES, KEY_TYPE_PATTERN, normaliseKey, type EntityKey } from "./keys.js";

const keyTypeSchema = z.string().regex(KEY_TYPE_PATTERN, "must be lower case words joined by _, e.g. tax_id");

const platformKeySchema = z.strictObject({ type: keyTypeSchema, value: z.string().min(1).max(300) });

const scoreBetween = z.number().min(0).max(1);

export const entityResolutionOptionsSchema = z
  .strictObject({
    /** Country of phone numbers and tax ids written without a country code (ISO 3166 alpha-2). */
    defaultCountry: z
      .string()
      .length(2)
      .transform((value) => value.toUpperCase())
      .refine((value) => CALLING_CODES[value] !== undefined, { message: `must be one of ${Object.keys(CALLING_CODES).join(", ")}` })
      .default("PL"),
    /** Key types that attach an observation at once and merge entities. The rest only add to the score. */
    hardKeyTypes: z.array(keyTypeSchema).default([...BUILT_IN_KEY_TYPES]),
    /**
     * Keys several real things share (a booking portal's domain, a franchise's central phone): stored, never used to
     * attach, merge or find candidates. Normalised like any key; more can be marked at runtime (`markPlatformKey`).
     */
    platformKeys: z.array(platformKeySchema).default([]),
    /** `merge`: at or above, the rule score attaches or merges. `review`: at or above (and below `merge`), the judge or a person decides. */
    thresholds: z.strictObject({ merge: scoreBetween.default(0.85), review: scoreBetween.default(0.6) }).default({ merge: 0.85, review: 0.6 }),
    weights: z
      .strictObject({ name: scoreBetween.default(0.5), address: scoreBetween.default(0.2), geo: scoreBetween.default(0.2), softKeys: scoreBetween.default(0.1) })
      .default({ name: 0.5, address: 0.2, geo: 0.2, softKeys: 0.1 }),
    geo: z
      .strictObject({ closeMeters: z.number().min(0).default(50), farMeters: z.number().positive().default(1000) })
      .default({ closeMeters: 50, farMeters: 1000 }),
    /** Most candidate entities scored per observation or entity, by the most shared keys and name tokens. */
    maxCandidates: z.number().int().min(1).max(500).default(50),
    judge: z.strictObject({ maxCallsPerRun: z.number().int().min(0).max(10_000).default(20) }).default({ maxCallsPerRun: 20 }),
    /** An entity with more distinct values than this of one hard key type is listed as suspicious. */
    suspicious: z.strictObject({ maxDistinctHardKeys: z.number().int().min(1).default(3) }).default({ maxDistinctHardKeys: 3 }),
    /** The role of `auth({ roles })` that may open the admin page and decide reviews. */
    adminRole: z.string().min(1).default("admin"),
  })
  .superRefine((options, context) => {
    if (options.thresholds.review > options.thresholds.merge) {
      context.addIssue({ code: "custom", path: ["thresholds", "review"], message: "must not be above thresholds.merge" });
    }
    if (options.geo.closeMeters >= options.geo.farMeters) {
      context.addIssue({ code: "custom", path: ["geo", "closeMeters"], message: "must be below geo.farMeters" });
    }
    options.platformKeys.forEach((key, index) => {
      if (normaliseKey(key, { defaultCountry: options.defaultCountry }) === null) {
        context.addIssue({ code: "custom", path: ["platformKeys", index, "value"], message: `is not a valid ${key.type}` });
      }
    });
  })
  .transform((options) => ({
    ...options,
    // Checked above: every platform key normalises.
    platformKeys: options.platformKeys.map((key) => normaliseKey(key, { defaultCountry: options.defaultCountry }) as EntityKey),
  }));

export type EntityResolutionOptionsInput = z.input<typeof entityResolutionOptionsSchema>;
export type EntityResolutionOptions = z.output<typeof entityResolutionOptionsSchema>;
