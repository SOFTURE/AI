// @vitest-environment happy-dom
// A rejected action (the network drops mid-submit, a stale action after a deploy) shows the generic error under the
// connection instead of reaching the error boundary; a typed username stays, a password or key never comes back.
import { connectionsMessages } from "@softure-ai/connections";
import { ConnectionsPanel, type ConnectionPanelAction, type ConnectionPanelRow } from "@softure-ai/connections/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = connectionsMessages.en;
const UNEXPECTED = en.errors.core.unexpected;
const reject: ConnectionPanelAction = () => Promise.reject(new TypeError("Failed to fetch"));
const ok: ConnectionPanelAction = () => Promise.resolve({ status: "ok" });

const GOOGLE: ConnectionPanelRow = {
  provider: "google",
  accountId: "default",
  kind: "oauth",
  label: "Google",
  status: "not_connected",
  statusLabel: "Not connected",
  details: [],
  lastError: null,
  hint: null,
};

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

describe("ConnectionsPanel with a rejected action", () => {
  it("shows the generic error under a connection whose Connect rejected", async () => {
    render(<ConnectionsPanel rows={[GOOGLE]} actions={{ start: reject, save: ok, disconnect: ok }} messages={en} />);
    await submitForm(screen.getByRole("button", { name: en.actions.connect }));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(console.error).toHaveBeenCalled();
  });

  it("keeps the typed username and drops the password when saving the credentials rejected", async () => {
    const row: ConnectionPanelRow = { ...GOOGLE, provider: "feed", kind: "basic", label: "Feed" };
    render(<ConnectionsPanel rows={[row]} actions={{ start: ok, save: reject, disconnect: ok }} messages={en} />);
    fireEvent.change(getInput("username"), { target: { value: "ada" } });
    fireEvent.change(getInput("password"), { target: { value: "secret-password" } });
    await submitForm(getInput("username"));
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(getInput("username").value).toBe("ada");
    expect(getInput("password").value).toBe("");
  });
});
