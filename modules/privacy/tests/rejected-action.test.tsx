// @vitest-environment happy-dom
// A rejected delete action (the network drops mid-submit, a stale action after a deploy) shows the generic error in
// the form instead of reaching the error boundary; the password never comes back.
import { privacyMessages } from "@softure-ai/privacy";
import { DeleteAccountForm } from "@softure-ai/privacy/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = privacyMessages.en;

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

describe("DeleteAccountForm with a rejected action", () => {
  it("shows the generic error and drops the password", async () => {
    render(<DeleteAccountForm action={() => Promise.reject(new TypeError("Failed to fetch"))} messages={en} />);
    fireEvent.change(getInput("password"), { target: { value: "secret-password" } });
    await submitForm(getInput("password"));
    expect(screen.getByRole("alert").textContent).toBe(en.errors.core.unexpected);
    expect(getInput("password").value).toBe("");
    expect(console.error).toHaveBeenCalled();
  });
});
