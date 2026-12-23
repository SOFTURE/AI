// Public API of @softure-ai/billing: the module factory for softure.config.ts, its rate limit bucket,
// the manual and Stripe payment adapters, Stripe's webhook signature, the pure entitlement state
// machine and plan periods, prices, types, messages and the tables. Reading and changing
// entitlements, granting plans, starting payments and recording provider payments is in
// `@softure-ai/billing/server`, the Next.js adapter (write guard, payment and admin pages, actions,
// the Stripe webhook route, current badge and notice) in `/next`, the components in `/ui`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import type { RateLimitBucketInput } from "@softure-ai/security";
import { billingMessages } from "./messages/index.js";
import { billingOptionsSchema } from "./options.js";
import { checkBillingTables } from "./server/health.js";
import { billingPrivacyContributor } from "./server/privacy.js";

export const MODULE_ID = "billing";

/**
 * The rate limit bucket payments consume, with its default to spread into `security({ buckets })`:
 * `billing-payment` per account (a payment page sent again and again).
 */
export const BILLING_RATE_LIMIT_BUCKETS = {
  "billing-payment": { limit: 5, windowMinutes: 60, key: "account" },
} as const satisfies Readonly<Record<string, RateLimitBucketInput>>;

/**
 * Enables entitlements, plans and payments in `softure.config.ts` (after `security` and `auth`):
 * `billing({ trial: { days: 14 }, plans: [{ id: "monthly", name: { en: "Monthly" }, price: { amount: 2900, currency: "PLN" }, period: "month" }], payment: stripe() })`
 * (or `manual({ onRequest })` for invoices).
 */
export const billing = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.13.1",
    runtimes: ["node", "workers"],
    dependsOn: { security: "^0.2.0", auth: "^0.2.0", mailing: "^0.3.0?", ops: "^0.2.0?", jobs: "^0.1.1?", "mcp-access": "^0.7.13?" },
    dbSchema: "billing",
    tables: ["entitlements", "payments", "payment_requests", "manual_grants", "trial_extensions", "usage", "sales_events"],
    env: [
      {
        name: "STRIPE_SECRET_KEY",
        required: false,
        description: "Secret API key of the stripe() payment adapter (sk_test_... in the sandbox), read on every payment; not needed with stripe({ secretKey }) or another adapter.",
      },
      {
        name: "STRIPE_WEBHOOK_SECRET",
        required: false,
        description: "Signing secret (whsec_...) of the Stripe webhook endpoint that points at stripeWebhookRoute; required when that route is mounted.",
      },
    ],
    switches: [],
    routes: { payment: "/payment", admin: "/admin/billing", webhook: "/api/billing/webhook" },
    mount: [{ kind: "route-handler", path: "app/api/billing/webhook/route.ts", export: "stripeWebhookRoute" }],
    privacy: { exports: true, deletes: true },
  },
  messages: billingMessages,
  options: billingOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  privacy: billingPrivacyContributor,
  health: checkBillingTables,
});

export { getDayNumber, getDaysLeft, getStartOfDay, getTrialEnd, parseDay } from "./calendar.js";
export {
  ENTITLEMENT_STATUSES,
  INITIAL_ADMIN_ACTION_STATE,
  INITIAL_GRANT_FORM_STATE,
  INITIAL_PAYMENT_FORM_STATE,
  INITIAL_TRIAL_FORM_STATE,
  PERIOD_UNITS,
  type AccessFallback,
  type AdminActionErrorCode,
  type AdminActionState,
  type AdminErrorCode,
  type BillingErrorCode,
  type TrialExtensionErrorCode,
  type TrialFormErrorCode,
  type TrialFormState,
  type BillingFormErrorCode,
  type Entitlement,
  type EntitlementEvent,
  type EntitlementRecord,
  type EntitlementStatus,
  type GrantFormErrorCode,
  type GrantFormState,
  type LocalizedText,
  type PaymentErrorCode,
  type PaymentFormErrorCode,
  type AccessChange,
  type AccessChangedEvent,
  type GetAccountChannel,
  type OnAccessChanged,
  type PaymentFormState,
  type PaymentGrant,
  type PeriodUnit,
  type Plan,
  type PlanPeriod,
  type PlanPrice,
  USAGE_PERIODS,
  type AccountLimits,
  type UsageErrorCode,
  type UsageLimits,
  type UsagePeriod,
  type UsageState,
} from "./contract.js";
export { applyEntitlementEvent, hasWriteAccess, resolveEntitlement, type EntitlementPolicy } from "./entitlement.js";
export { CHECKOUT_PARAM, CHECKOUT_RESULTS, type CheckoutResult } from "./fields.js";
export { invoiceDetailsSchema, type InvoiceFieldErrorCode } from "./invoice.js";
export { manual, type ManualPaymentOptions } from "./manual.js";
export { billingMessages, getBillingErrorMessage, type BillingMessages } from "./messages/index.js";
export {
  DEFAULT_REQUEST_EXPIRY_DAYS,
  MAX_DAYS,
  MAX_FEATURES,
  MAX_PERIOD_COUNT,
  MAX_METERS,
  MAX_PLANS,
  MAX_PRICE_AMOUNT,
  MAX_USAGE_LIMIT,
  PARTIAL_REFUND_POLICIES,
  type PartialRefundPolicy,
  type BillingOptions,
  type BillingOptionsInput,
} from "./options.js";
export {
  isPaymentProvider,
  type InvoiceDetails,
  type PaymentAccount,
  type PaymentContext,
  type PaymentProvider,
  type PaymentRequest,
  type PaymentStart,
} from "./payment.js";
export { findPlan, getLocalizedText, getPeriodEnd, getPlanGrant, LIFETIME_GRANT_PLAN_ID } from "./plans.js";
export {
  getPaymentGrant,
  getRefundEvent,
  getRestoredDays,
  getTakenBackDays,
  getUnusedDays,
  isFullShare,
  moveBackByDays,
  moveForwardByDays,
  type RefundShare,
  type RefundTiming,
  type RestoredDaysInput,
} from "./refund.js";
export {
  ACCESS_REMINDER_KINDS,
  DEFAULT_CATCH_UP_DAYS,
  getAccessReminder,
  getAccessReminderScope,
  MAX_CATCH_UP_DAYS,
  type AccessReminder,
  type AccessReminderInput,
  type AccessReminderKind,
} from "./reminder.js";
export {
  findUpgradePlanIds,
  getDeclaredMeters,
  getUsagePeriod,
  getUsageState,
  isDeclaredMeter,
  resolveLimit,
  resolveLimits,
  type LimitSubject,
  type UsagePeriodBounds,
  type UsageStateInput,
} from "./usage.js";
export { CURRENCY_MINOR_UNIT_DIGITS } from "./currency-digits.js";
export { formatPrice, getMinorUnitDigits, isSupportedCurrency } from "./price.js";
export { billingSchema, entitlements, manualGrants, paymentRequests, payments, SALES_EVENT_TYPES, salesEvents, trialExtensions, usage } from "./schema.js";
export { getCheckoutSessionParams, stripe, STRIPE_API_BASE, STRIPE_SECRET_KEY_ENV, STRIPE_TIMEOUT_MS, type StripeOptions } from "./stripe.js";
export {
  describeStripePriceProblem,
  fromStripeAmount,
  getStripeMinorUnitDigits,
  STRIPE_THREE_DECIMAL_CURRENCIES,
  STRIPE_ZERO_DECIMAL_CURRENCIES,
  toStripeAmount,
} from "./stripe-currency.js";
export {
  parseStripeEvent,
  readStripeWebhook,
  signStripePayload,
  STRIPE_METADATA,
  STRIPE_SIGNATURE_HEADER,
  STRIPE_SIGNATURE_TOLERANCE_SECONDS,
  verifyStripeSignature,
  type FailedRefund,
  type PaidCheckout,
  type SignStripePayloadInput,
  type StripeWebhookError,
  type StripeWebhookEvent,
  type VerifyStripeSignatureInput,
} from "./stripe-webhook.js";
