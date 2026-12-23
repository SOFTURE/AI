// @vitest-environment happy-dom
// A rejected cancel action (the network drops mid-submit, a stale action after a deploy) shows the panel's failure
// message under the row instead of reaching the error boundary.
import { mailingMessages } from "@softure-ai/mailing";
import { OutreachPanel } from "@softure-ai/mailing/next";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = mailingMessages.en;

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

describe("OutreachPanel with a rejected cancel action", () => {
  it("shows the failure message under the queued message", async () => {
    const message = { id: "m-1", heading: "To ada@example.com", status: "queued", statusLabel: "Queued", details: [], canCancel: true } as const;
    render(<OutreachPanel mailboxes={[]} filters={[]} queue={[message]} replies={[]} cancel={() => Promise.reject(new TypeError("Failed to fetch"))} messages={en} />);
    await submitForm(getInput("id"));
    expect(screen.getByRole("alert").textContent).toBe(en.admin.failed);
    expect(console.error).toHaveBeenCalled();
  });
});
