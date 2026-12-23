import { type ActionRejection, getSubmittedText } from "@softure-ai/ui";
import type { AdminActionState, GrantFormState, PaymentFormState, TrialFormState } from "../contract.js";
import { EMAIL_FIELD, INVOICE_FIELDS, PLAN_FIELD, TRIAL_LAST_DAY_FIELD } from "../fields.js";

// The states billing's forms show when their server action rejects (the network drops, a stale action after a
// deploy): the generic error, with the typed values kept so the user does not type them again.

/** The fields of `names` that were submitted as text, by name. */
function getTexts(formData: FormData, names: readonly string[]): Record<string, string> {
  return Object.fromEntries(names.flatMap((name) => {
    const value = getSubmittedText(formData, name);
    return value === undefined ? [] : [[name, value] as const];
  }));
}

export function getRejectedPaymentState({ payload }: ActionRejection<PaymentFormState, FormData>): PaymentFormState {
  return { status: "error", error: "core.unexpected", values: getTexts(payload, Object.values(INVOICE_FIELDS)) };
}

export function getRejectedGrantState({ payload }: ActionRejection<GrantFormState, FormData>): GrantFormState {
  const email = getSubmittedText(payload, EMAIL_FIELD);
  const planId = getSubmittedText(payload, PLAN_FIELD);
  return { status: "error", error: "core.unexpected", ...(email === undefined ? {} : { email }), ...(planId === undefined ? {} : { planId }) };
}

export function getRejectedTrialState({ payload }: ActionRejection<TrialFormState, FormData>): TrialFormState {
  const email = getSubmittedText(payload, EMAIL_FIELD);
  const lastDay = getSubmittedText(payload, TRIAL_LAST_DAY_FIELD);
  return { status: "error", error: "core.unexpected", ...(email === undefined ? {} : { email }), ...(lastDay === undefined ? {} : { lastDay }) };
}

export function getRejectedAdminState({ payload }: ActionRejection<AdminActionState, FormData>): AdminActionState {
  const email = getSubmittedText(payload, EMAIL_FIELD);
  return { status: "error", error: "core.unexpected", ...(email === undefined ? {} : { email }) };
}
