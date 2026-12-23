// @vitest-environment happy-dom
// A rejected join action (the network drops mid-submit, a stale action after a deploy) shows the generic error
// inside the form instead of reaching the error boundary, and the typed email and checked scopes stay.
import { getScopeFieldName, waitlistMessages } from "@softure-ai/waitlist";
import { WaitlistForm, type WaitlistFormScope } from "@softure-ai/waitlist/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = waitlistMessages.en;
const UNEXPECTED = en.errors.core.unexpected;
const SCOPES: WaitlistFormScope[] = [
  { id: "launch", label: "Tell me when it opens.", required: false },
  { id: "newsletter", label: "Send me the newsletter.", required: false },
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function getInput(name: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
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

describe("WaitlistForm with a rejected action", () => {
  it("shows the generic error, keeps the email and the checked scopes", async () => {
    render(<WaitlistForm action={() => Promise.reject(new TypeError("Failed to fetch"))} scopes={SCOPES} placement="hero" messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    fireEvent.click(getInput(getScopeFieldName("newsletter")));
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
    expect(getInput(getScopeFieldName("newsletter")).checked).toBe(true);
    expect(getInput(getScopeFieldName("launch")).checked).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
