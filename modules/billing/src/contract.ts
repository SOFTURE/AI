// Result types and error codes of the billing module. No user-facing copy here: the UI translates
// codes through `messages` (docs/02-module-standard.md §6).
import type { CoreErrorCode, LocalizedText as CoreLocalizedText, ModuleContext } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import type { InvoiceFieldErrorCode } from "./invoice.js";

export type BillingErrorCode =
  /** The account may read but not write: its trial or its paid access ended. */
  | "billing.read_only"
  /** No account has this id. */
  | "billing.account_unknown"
  /** A grant or a trial extension that ends now or earlier. */
  | "billing.end_not_in_future";

/** Why an admin could not extend a trial (`extendTrialManually`). */
export type TrialExtensionErrorCode =
  | "billing.account_unknown"
  | "billing.end_not_in_future"
  /** The trial already ends then or later: an extension would change nothing. */
  | "billing.trial_not_extended";

/** Every code a guarded write can show: the guard's own and the generic ones. */
export type BillingFormErrorCode = BillingErrorCode | CoreErrorCode;

export const ENTITLEMENT_STATUSES = ["trial", "paid", "free", "read_only"] as const;

export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

/** What is stored per account (or derived for an account without a row). */
export interface EntitlementRecord {
  /** The first instant the trial no longer covers. */
  readonly trialEndsAt: Date;
  /**
   * The first instant dated paid access no longer covers; null when never paid or revoked. Kept
   * under lifetime access, so a refunded lifetime falls back to the periods bought beside it.
   */
  readonly paidUntil: Date | null;
  /** Paid access without an end; it wins over `paidUntil`. */
  readonly isLifetime: boolean;
}

/**
 * What an account falls back to when its trial or paid access ends: the free tier when the app declares
 * `billing({ free })`, read-only otherwise.
 */
export type AccessFallback = "free" | "read_only";

/** Where an account stands at one instant: the state machine's answer. */
export type Entitlement =
  | {
      readonly status: "trial";
      readonly endsAt: Date;
      /** Calendar days of access left in the app's time zone, today included. */
      readonly daysLeft: number;
      /** Inside the trial reminder window: time to show the notice. */
      readonly isEnding: boolean;
      /** What the account has once the trial ends (and nothing paid follows): `free` with a free tier; absent means read-only. */
      readonly afterEnd?: AccessFallback;
    }
  | {
      readonly status: "paid";
      /** Null for lifetime access. */
      readonly endsAt: Date | null;
      /** Null for lifetime access. */
      readonly daysLeft: number | null;
      /** Inside the paid reminder window; never for lifetime access. */
      readonly isEnding: boolean;
      /** What the account has once paid access ends: `free` with a free tier; absent means read-only. */
      readonly afterEnd?: AccessFallback;
    }
  | {
      /**
       * The free tier (`billing({ free })`): no paid access and no trial left, write access without an end, held only
       * by the free usage limits.
       */
      readonly status: "free";
      /** When the trial or paid access ended; the account's start when it never had a trial. */
      readonly since: Date;
      /** Which access ended last. */
      readonly reason: "trial_ended" | "paid_ended";
    }
  | {
      readonly status: "read_only";
      /** When write access ended. */
      readonly since: Date;
      /** Which access ended last. */
      readonly reason: "trial_ended" | "paid_ended";
    };

/** A change to an account's entitlement, applied by `changeEntitlement`. */
export type EntitlementEvent =
  /** Paid access until `until`; never shortens a later end already granted. */
  | { readonly type: "grant"; readonly until: Date }
  /** Paid access without an end; the dated end stays beside it. */
  | { readonly type: "grant_lifetime" }
  /** Removes all paid access (a mistaken grant), lifetime included; the trial stays as it was. */
  | { readonly type: "revoke" }
  /**
   * Moves dated paid access back to end at `until` (a refunded period); never lengthens it. An end
   * at or before the trial's end drops dated paid access: the account is back on its trial.
   */
  | { readonly type: "shorten"; readonly until: Date }
  /** Ends lifetime access (a refunded lifetime); dated paid access stays. */
  | { readonly type: "end_lifetime" }
  /** Moves the trial end to `until`; never shortens it. */
  | { readonly type: "extend_trial"; readonly until: Date }
  /**
   * Merges a record carried over from another system (`importEntitlement`): each end only moves
   * later and lifetime only turns on, so an import never takes access away and a repeat changes
   * nothing. Ends may lie in the past: an ended trial or period is recorded as it was. Null keeps
   * what the account has.
   */
  | { readonly type: "import"; readonly trialEndsAt: Date | null; readonly paidUntil: Date | null; readonly isLifetime: boolean };

/** What one payment of a plan added to an account, stored with the payment so a refund takes back only that. */
export type PaymentGrant =
  /** A paid period from where access ended (or the payment's instant) to the period's end. */
  | { readonly kind: "period"; readonly from: Date; readonly until: Date }
  | { readonly kind: "lifetime" };

/**
 * How an account's access changed: a plan, lifetime access or refunded days were granted (a manual grant, a provider
 * payment, a failed refund giving days back), a grant or a payment was taken back (a revoke, a full or partial
 * refund), or an admin extended the trial.
 */
export type AccessChange = "granted" | "refunded" | "trial_extended";

/** What `billing({ onAccessChanged })` gets after a change committed. */
export interface AccessChangedEvent {
  readonly accountId: string;
  readonly change: AccessChange;
  /**
   * The plan the grant or the refunded payment was for (`LIFETIME_GRANT_PLAN_ID` for lifetime access granted without
   * a plan); null for a trial extension.
   */
  readonly planId: string | null;
  /**
   * The end of the access the change is about, the first instant it no longer covers: the new trial end for
   * `trial_extended`, otherwise paid access' end after the change (null for lifetime access, or when no paid access
   * is left).
   */
  readonly endsAt: Date | null;
  /** Where the account stands after the change. */
  readonly entitlement: Entitlement;
}

/**
 * The app's hook on access changes, e.g. an analytics event per grant. Called after the change's transaction
 * committed, with the context the change ran with; a throw or a rejection is logged and never undoes or fails it.
 */
export type OnAccessChanged = (event: AccessChangedEvent, ctx: ModuleContext<Queryable>) => void | Promise<void>;

/**
 * The acquisition channel of an account for the sales feed (`billing({ feed: { getAccountChannel } })`), e.g. what
 * auth's `onChannel` stored for it; null when it has none. Called once per account on a feed page; a throw is logged
 * and read as null.
 */
export type GetAccountChannel = (accountId: string, ctx: ModuleContext<Queryable>) => string | null | Promise<string | null>;

/** Copy per locale (any BCP 47 tag); a locale without its own text falls back to its language, then `en`. */
export type LocalizedText = CoreLocalizedText;

export const PERIOD_UNITS = ["day", "week", "month", "year"] as const;

export type PeriodUnit = (typeof PERIOD_UNITS)[number];

/** How long one payment of a plan gives access: `count` units, or for good. */
export type PlanPeriod = { readonly unit: PeriodUnit; readonly count: number } | { readonly unit: "lifetime" };

/** A price in the currency's minor unit (cents, grosze; whole yen for JPY), as payment providers take it. */
export interface PlanPrice {
  readonly amount: number;
  /** ISO 4217, upper case, e.g. `PLN`, `EUR`. */
  readonly currency: string;
}

/** A plan from `billing({ plans })`. */
export interface Plan {
  /** Kebab-case, unique; the payment page and the payment providers name the plan by it. */
  readonly id: string;
  readonly name: LocalizedText;
  readonly description?: LocalizedText;
  readonly price: PlanPrice;
  readonly period: PlanPeriod;
  /** What the plan includes, one line each, in the order the tile lists them. */
  readonly features: readonly LocalizedText[];
  /** Drawn as the recommended plan. */
  readonly isFeatured: boolean;
  /** Usage limits of paid access bought with this plan, per meter (null: no limit). */
  readonly limits?: UsageLimits;
}

/** Usage limits per meter, per period: a count, or null for no limit. */
export type UsageLimits = Readonly<Record<string, number | null>>;

/** Why a payment could not start. */
export type PaymentErrorCode =
  /** A plan id the config does not declare: a tampered or outdated form. */
  | "billing.plan_unknown"
  /** An invoice field is missing, too long or has control characters; `fieldErrors` says which. */
  | "billing.invoice_details_invalid"
  /** The payment provider refused or failed; nothing was charged or requested. */
  | "billing.payment_failed"
  /** The account has lifetime access: there is nothing left to pay for or grant. */
  | "billing.lifetime_active";

/** Every code the payment form can show, the invoice fields' own included. */
export type PaymentFormErrorCode = PaymentErrorCode | InvoiceFieldErrorCode | "security.rate_limited" | CoreErrorCode;

/** Every code the admin grant form can show. */
export type GrantFormErrorCode = "billing.plan_unknown" | "billing.account_unknown" | "billing.lifetime_active" | "auth.forbidden" | CoreErrorCode;

/** Every code the admin trial form can show. */
export type TrialFormErrorCode =
  | TrialExtensionErrorCode
  /** The last day is not a calendar day (`YYYY-MM-DD`). */
  | "billing.day_invalid"
  | "auth.forbidden"
  | CoreErrorCode;

/** Why an admin could not act on a request or a manual grant. */
export type AdminErrorCode =
  /** The request was granted or dismissed already, or never existed. */
  | "billing.request_closed"
  /** The grant was revoked already, or never existed. */
  | "billing.grant_revoked";

/** Every code the admin page's buttons and account lookup can show. */
export type AdminActionErrorCode = AdminErrorCode | GrantFormErrorCode;

/** What the payment action returns to its form (`useActionState`). */
export interface PaymentFormState {
  readonly status: "idle" | "requested" | "error";
  readonly error?: PaymentFormErrorCode;
  /** Errors of single invoice fields, by field name. */
  readonly fieldErrors?: Readonly<Record<string, PaymentFormErrorCode>>;
  /** The invoice details as typed, to fill the fields again after an error. */
  readonly values?: Readonly<Record<string, string>>;
}

export const INITIAL_PAYMENT_FORM_STATE: PaymentFormState = { status: "idle" };

/** What the admin grant action returns to its form (`useActionState`). */
export interface GrantFormState {
  readonly status: "idle" | "granted" | "error";
  readonly error?: GrantFormErrorCode;
  /** After a grant: what the account has now, in the app's copy. */
  readonly notice?: string;
  /** The email and plan as sent, to fill the form again after an error. */
  readonly email?: string;
  readonly planId?: string;
}

export const INITIAL_GRANT_FORM_STATE: GrantFormState = { status: "idle" };

/** What the admin trial action returns to its form (`useActionState`). */
export interface TrialFormState {
  readonly status: "idle" | "extended" | "error";
  readonly error?: TrialFormErrorCode;
  /** After an extension: the trial's new last day, in the app's copy. */
  readonly notice?: string;
  /** The email and last day as sent, to fill the form again after an error. */
  readonly email?: string;
  readonly lastDay?: string;
}

export const INITIAL_TRIAL_FORM_STATE: TrialFormState = { status: "idle" };

/** What an admin button (grant or dismiss a request, revoke a grant, find an account) returns to its form. */
export type AdminActionState =
  | { readonly status: "idle" }
  | { readonly status: "done" }
  | { readonly status: "error"; readonly error: AdminActionErrorCode; readonly email?: string };

export const INITIAL_ADMIN_ACTION_STATE: AdminActionState = { status: "idle" };

/** The periods usage is counted in. */
export const USAGE_PERIODS = ["month"] as const;

/** A calendar month in the app's time zone. */
export type UsagePeriod = (typeof USAGE_PERIODS)[number];

/** Why a consumption was refused (`consumeUsage`). */
export type UsageErrorCode =
  /** The account used up its limit for this meter in this period. */
  | "billing.quota_exhausted"
  /** No account has this id. */
  | "billing.account_unknown";

/** The limits an account has now (`getLimits`). */
export interface AccountLimits {
  readonly status: EntitlementStatus;
  /** The plan paying for today; null on a trial, the free tier, read-only, or paid access no recorded grant explains. */
  readonly planId: string | null;
  /** Every meter the config declares, with this account's limit (null: no limit). */
  readonly limits: UsageLimits;
}

/** One meter of one account in the current period (`getUsage`, `consumeUsage`). */
export interface UsageState {
  readonly meter: string;
  readonly period: UsagePeriod;
  /** Used in this period, the consumption just made included. */
  readonly used: number;
  /** Null: no limit. */
  readonly limit: number | null;
  /** What is left in this period (0 once used up, also when a lower limit leaves `used` above it); null without a limit. */
  readonly remaining: number | null;
  /** The first instant of the period, the start of the 1st of the month in the app's time zone. */
  readonly periodStart: Date;
  /** The first instant of the next period, when the count starts again from 0. */
  readonly resetsAt: Date;
}
