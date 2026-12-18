// The options an app passes to `billing({ ... })` in softure.config.ts, parsed at startup.
import { isLocale } from "@softure-ai/core";
import { z } from "zod";
import { parseDay } from "./calendar.js";
import { PERIOD_UNITS, type GetAccountChannel, type OnAccessChanged, type PlanPeriod } from "./contract.js";
import { isPaymentProvider, type PaymentProvider } from "./payment.js";
import { isSupportedCurrency } from "./price.js";

/** The longest trial or reminder window, in days. */
export const MAX_DAYS = 365;
/** The most plans the config declares. */
export const MAX_PLANS = 12;
/** The most feature lines one plan lists. */
export const MAX_FEATURES = 20;
/** The highest price, in the currency's minor unit. */
export const MAX_PRICE_AMOUNT = 100_000_000;
/** The most units one period counts. */
export const MAX_PERIOD_COUNT = 1000;
/** The highest usage limit one meter declares, per period. */
export const MAX_USAGE_LIMIT = 1_000_000_000;
/** The most meters one limits block declares. */
export const MAX_METERS = 20;
/** How long an open invoice request waits by default before it expires, in days. */
export const DEFAULT_REQUEST_EXPIRY_DAYS = 30;
/**
 * What a partial refund of a provider payment does to access: `pro_rata` takes back the refunded
 * share of the payment's unused days, `keep_access` takes back nothing until the whole payment is
 * refunded.
 */
export const PARTIAL_REFUND_POLICIES = ["pro_rata", "keep_access"] as const;
export type PartialRefundPolicy = (typeof PARTIAL_REFUND_POLICIES)[number];

const daysSchema = z.number().int().min(0).max(MAX_DAYS);

/** Kebab-case, at most 64 characters. */
const PLAN_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Copy per locale; a locale without its own text falls back to `en`. */
const localizedTextSchema = z
  .record(z.string().refine(isLocale, "must be a BCP 47 language tag"), z.string().trim().min(1).max(500))
  .refine((text) => text.en !== undefined, "needs at least an en text");

/**
 * Usage limits per meter (`ai-calls: 100`), per period: an integer from 0, or null for no limit. A
 * meter the block leaves out has limit 0 in that state or plan.
 */
const limitsSchema = z
  .record(
    z.string().max(64, "must be at most 64 characters").regex(PLAN_ID_PATTERN, "must be kebab-case, e.g. ai-calls"),
    z.number().int().min(0).max(MAX_USAGE_LIMIT).nullable(),
  )
  .refine((limits) => Object.keys(limits).length <= MAX_METERS, `declares at most ${String(MAX_METERS)} meters`)
  .default({});

const periodSchema = z.union([
  z.enum([...PERIOD_UNITS, "lifetime"]).transform((unit): PlanPeriod => (unit === "lifetime" ? { unit } : { unit, count: 1 })),
  z.strictObject({ unit: z.enum(PERIOD_UNITS), count: z.number().int().min(1).max(MAX_PERIOD_COUNT).default(1) }),
  z.strictObject({ unit: z.literal("lifetime") }),
]);

const planSchema = z.strictObject({
  /** Kebab-case and unique, e.g. `monthly`; the payment page and the providers name the plan by it. */
  id: z.string().max(64, "must be at most 64 characters").regex(PLAN_ID_PATTERN, "must be kebab-case, e.g. pro-yearly"),
  name: localizedTextSchema,
  description: localizedTextSchema.optional(),
  price: z.strictObject({
    /** In the currency's minor unit: 2900 is 29.00 PLN. */
    amount: z.number().int().min(0).max(MAX_PRICE_AMOUNT),
    currency: z.string().refine((code) => /^[A-Z]{3}$/.test(code) && isSupportedCurrency(code), "must be an upper-case ISO 4217 currency code billing knows, e.g. PLN"),
  }),
  /** `"month"`, `"year"`, `"lifetime"`, or `{ unit, count }` such as `{ unit: "month", count: 3 }`. */
  period: periodSchema,
  features: z.array(localizedTextSchema).max(MAX_FEATURES).default([]),
  isFeatured: z.boolean().default(false),
  /** Usage limits of paid access bought with this plan; a meter left out falls back to `paid.limits`. */
  limits: limitsSchema,
});

export const billingOptionsSchema = z.strictObject({
  trial: z
    .strictObject({
      /** Length of the trial every account starts with, the registration day included; 0 for none. */
      days: daysSchema.default(14),
      /** From how many days left the trial notice shows; 0 never. */
      reminderDays: daysSchema.default(3),
      /**
       * The first day a trial can start, `YYYY-MM-DD` in the app's time zone: an account created
       * before it (without an entitlement row) gets its trial from this day. For turning billing on
       * for accounts that already exist.
       */
      startsAt: z
        .string()
        .refine((day) => parseDay(day) !== null, "must be a calendar day as YYYY-MM-DD, e.g. 2026-11-01")
        .optional(),
      /** Usage limits during the trial. */
      limits: limitsSchema,
    })
    .prefault({}),
  paid: z
    .strictObject({
      /** From how many days left the renewal notice shows; 0 never. Lifetime access never ends. */
      reminderDays: daysSchema.default(7),
      /** Usage limits of paid access whose plan has none for a meter, or whose plan is unknown (an import). */
      limits: limitsSchema,
    })
    .prefault({}),
  /**
   * A free tier without an end (freemium): an account without paid access, once its trial (if any) ends, keeps write
   * access and is held only by these usage limits, instead of turning read-only. Absent: no free tier.
   */
  free: z
    .strictObject({
      /** Usage limits of the free tier. */
      limits: limitsSchema,
    })
    .optional(),
  readOnly: z
    .strictObject({
      /** Usage limits of a read-only account (never reached when `free` is set). */
      limits: limitsSchema,
    })
    .prefault({}),
  requests: z
    .strictObject({
      /**
       * Days an open invoice request waits for the admin, counted from the buyer's last ask:
       * `expireStaleRequests` (run daily) then closes it as `expired` and clears its invoice
       * details. From 1 to 365.
       */
      expireAfterDays: z.number().int().min(1).max(MAX_DAYS).default(DEFAULT_REQUEST_EXPIRY_DAYS),
    })
    .prefault({}),
  /** The plans the pricing tiles and the payment page offer, in the order they show them. */
  plans: z
    .array(planSchema)
    .max(MAX_PLANS)
    .default([])
    .superRefine((plans, context) => {
      const seen = new Set<string>();
      plans.forEach((plan, index) => {
        if (seen.has(plan.id)) context.addIssue({ code: "custom", message: `repeats the plan id "${plan.id}"`, path: [index, "id"] });
        seen.add(plan.id);
      });
    }),
  /** The payment adapter, e.g. `manual({ onRequest })`; the payment page needs one. */
  payment: z.custom<PaymentProvider>(isPaymentProvider, "must be a payment provider such as manual()").optional(),
  /**
   * A partial refund of a provider payment: `pro_rata` takes back the share of the payment's unused
   * days that the refunded money is of the money not refunded before (whole days, rounded down);
   * `keep_access` takes back nothing. Either way the refund that completes the amount acts as a
   * full refund, and a lifetime ends only then.
   */
  partialRefunds: z.enum(PARTIAL_REFUND_POLICIES).default("pro_rata"),
  /** The auth role that may grant plans in the admin page; declared in `auth({ roles })` unless `admin`. */
  adminRole: z.string().min(1).default("admin"),
  /**
   * Called after a grant, a refund (or a revoked grant) or a trial extension committed, e.g. to record an analytics
   * event; a throw is logged and never fails the change.
   */
  onAccessChanged: z.custom<OnAccessChanged>((value) => typeof value === "function", "must be a function").optional(),
  /** The sales feed (`billingFeedRoute` in `@softure-ai/billing/feed`). */
  feed: z
    .strictObject({
      /** The account's acquisition channel, added to each event; without it every event's `channel` is null. */
      getAccountChannel: z.custom<GetAccountChannel>((value) => typeof value === "function", "must be a function").optional(),
    })
    .prefault({}),
}).superRefine((options, context) => {
  const { payment } = options;
  if (payment?.checkPrice === undefined) return;
  options.plans.forEach((plan, index) => {
    const problem = payment.checkPrice?.(plan.price) ?? null;
    if (problem !== null) context.addIssue({ code: "custom", message: problem, path: ["plans", index, "price"] });
  });
});

export type BillingOptionsInput = z.input<typeof billingOptionsSchema>;
export type BillingOptions = z.output<typeof billingOptionsSchema>;
