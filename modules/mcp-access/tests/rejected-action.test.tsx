// @vitest-environment happy-dom
// A rejected issue action (the network drops mid-submit, a stale action after a deploy) shows the generic error
// inside the form instead of reaching the error boundary, and the typed token name stays.
import { mcpAccessMessages } from "@softure-ai/mcp-access";
import { TokenManager, type TokenManagerProps } from "@softure-ai/mcp-access/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = mcpAccessMessages.en;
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

function renderManager(overrides: Partial<TokenManagerProps>) {
  render(
    <TokenManager
      tools={[]}
      tokens={[]}
      allowWrites={false}
      maxTokens={20}
      issueAction={() => Promise.resolve({ status: "idle" })}
      revokeAction={() => Promise.resolve({ status: "idle" })}
      messages={en}
      {...overrides}
    />,
  );
}

describe("TokenManager with a rejected issue action", () => {
  it("shows the generic error in the issue form and keeps the token name", async () => {
    renderManager({ issueAction: reject });
    const name = screen.getByRole("textbox", { name: en.issue.name });
    fireEvent.change(name, { target: { value: "Laptop" } });
    await submitForm(name);
    expect(screen.getByRole("alert").textContent).toBe(UNEXPECTED);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: en.issue.name }).value).toBe("Laptop");
    expect(console.error).toHaveBeenCalled();
  });

  it("shows the generic error in the API token form and keeps its name", async () => {
    renderManager({
      issueAction: reject,
      apiScopes: [{ name: "recipes:read", description: "Reads your recipes.", accessText: en.apiScopes.read, isOffered: true }],
    });
    // Both issue forms label their field "Name": the API one is the form with the hidden `kind=api`.
    const getApiName = () => {
      const field = getInput("kind").form?.querySelector<HTMLInputElement>('input[name="name"]');
      if (field === null || field === undefined) throw new Error("No name field in the API token form");
      return field;
    };
    fireEvent.change(getApiName(), { target: { value: "Script" } });
    await submitForm(getApiName());
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(UNEXPECTED);
    expect(getApiName().value).toBe("Script");
  });
});
