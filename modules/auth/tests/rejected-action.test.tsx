// @vitest-environment happy-dom
// A rejected server action (the network drops mid-submit, a stale action after a deploy) shows the generic error
// inside the form instead of reaching the error boundary; the typed email stays, a password never comes back.
import { authMessages } from "@softure-ai/auth";
import { ChangePasswordForm, ForgotPasswordForm, InvitationPanel, LoginForm, RegisterForm, ResetPasswordForm } from "@softure-ai/auth/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = authMessages.en;
const UNEXPECTED = en.errors.core.unexpected;
const reject = () => Promise.reject(new TypeError("Failed to fetch"));
const idle = () => Promise.resolve({ status: "idle" } as const);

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

describe("auth forms with a rejected action", () => {
  it("LoginForm shows the generic error, keeps the email and drops the password", async () => {
    render(<LoginForm action={reject} messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    fireEvent.change(getInput("password"), { target: { value: "secret-password" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
    expect(getInput("password").value).toBe("");
    expect(console.error).toHaveBeenCalled();
  });

  it("RegisterForm shows the generic error and keeps the email", async () => {
    render(<RegisterForm action={reject} messages={en} requireConsent={false} minPasswordLength={10} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
  });

  it("ChangePasswordForm shows the generic error", async () => {
    render(<ChangePasswordForm action={reject} messages={en} minPasswordLength={10} />);
    await submitForm(screen.getByRole("button", { name: en.changePassword.submit }));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
  });

  it("ForgotPasswordForm shows the generic error and keeps the email", async () => {
    render(<ForgotPasswordForm action={reject} messages={en} ttlMinutes={30} />);
    fireEvent.change(getInput("email"), { target: { value: "ada@example.com" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("ada@example.com");
  });

  it("ResetPasswordForm shows the generic error", async () => {
    render(<ResetPasswordForm action={reject} messages={en} token="reset-token" minPasswordLength={10} />);
    await submitForm(screen.getByRole("button", { name: en.resetPassword.submit }));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
  });

  it("InvitationPanel's invite form shows the generic error and keeps the email", async () => {
    render(<InvitationPanel rows={[]} roles={[]} inviteAction={reject} resendAction={idle} revokeAction={idle} messages={en} />);
    fireEvent.change(getInput("email"), { target: { value: "grace@example.com" } });
    await submitForm(getInput("email"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("email").value).toBe("grace@example.com");
  });

  it("InvitationPanel's Resend shows the generic error under its row", async () => {
    const row = { id: "inv-1", email: "grace@example.com", title: "grace@example.com: Pending", details: [], isOpen: true };
    render(<InvitationPanel rows={[row]} roles={[]} inviteAction={idle} resendAction={reject} revokeAction={idle} messages={en} />);
    await submitForm(screen.getByRole("button", { name: en.invitations.resend }));
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(UNEXPECTED);
  });
});
