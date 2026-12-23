// @vitest-environment happy-dom
// A rejected server action (the network drops mid-submit, a stale action after a deploy) shows the generic error
// inside the form instead of reaching the error boundary, and the form keeps what was typed.
import { billingMessages } from "@softure-ai/billing";
import { AccountLookup, GrantForm, GrantHistory, PaymentForm, PaymentRequestList, TrialForm } from "@softure-ai/billing/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = billingMessages.en;
const UNEXPECTED = en.errors.core.unexpected;
const reject = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function getInput(name: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (input === null) throw new Error(`No field named ${name}`);
  return input;
}

async function submitForm(element: Element): Promise<void> {
  const form = element.closest("form");
  if (form === null) throw new Error("The element is not inside a form");
  await act(async () => {
    fireEvent.submit(form);
    await Promise.resolve();
  });
}

describe("billing forms with a rejected action", () => {
  it("PaymentForm shows the generic error and keeps the invoice details", async () => {
    render(<PaymentForm action={reject} planId="monthly" planName="Monthly" email="ada@example.com" collectsInvoiceDetails messages={en} />);
    fireEvent.change(getInput("invoiceName"), { target: { value: "Ada Lovelace Ltd" } });
    fireEvent.change(getInput("invoiceAddress"), { target: { value: "1 Analytical Way" } });
    await submitForm(getInput("invoiceName"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("invoiceName").value).toBe("Ada Lovelace Ltd");
    expect(getInput("invoiceAddress").value).toBe("1 Analytical Way");
    expect(console.error).toHaveBeenCalled();
  });

  it("GrantForm shows the generic error and keeps the email and plan", async () => {
    const plans = [
      { value: "monthly", label: "Monthly" },
      { value: "lifetime", label: "Lifetime" },
    ];
    render(<GrantForm action={reject} plans={plans} messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    fireEvent.change(getInput("plan"), { target: { value: "lifetime" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
    expect(getInput("plan").value).toBe("lifetime");
  });

  it("TrialForm shows the generic error and keeps the email and last day", async () => {
    render(<TrialForm action={reject} messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    fireEvent.change(getInput("trialLastDay"), { target: { value: "2026-12-31" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
    expect(getInput("trialLastDay").value).toBe("2026-12-31");
  });

  it("AccountLookup shows the generic error and keeps the email", async () => {
    render(<AccountLookup action={reject} messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    await submitForm(getInput("email"));
    // The lookup shows every error at its one field.
    expect(screen.getByText(UNEXPECTED)).toBeDefined();
    expect(getInput("email").value).toBe("ada@example.com");
  });

  it("GrantHistory's Revoke shows the generic error under its row", async () => {
    const row = {
      id: "33333333-3333-4333-8333-333333333333",
      title: "Monthly, granted from a request",
      statusText: "Active",
      isCurrent: true,
      details: [],
      revokeLabel: "Revoke Monthly",
    };
    render(<GrantHistory rows={[row]} revokeAction={reject} messages={en} />);
    await submitForm(screen.getByRole("button", { name: "Revoke Monthly" }));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
  });

  it("PaymentRequestList's Grant shows the generic error under its request", async () => {
    const request = {
      id: "11111111-1111-4111-8111-111111111111",
      title: "ada@example.com · Monthly",
      details: [],
      historyHref: "/admin/billing",
      grantLabel: "Grant Monthly",
      dismissLabel: "Dismiss the request",
    };
    render(<PaymentRequestList requests={[request]} grantAction={reject} dismissAction={reject} messages={en} />);
    await submitForm(screen.getByRole("button", { name: "Grant Monthly" }));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
  });
});
