// @vitest-environment happy-dom
// A rejected save (the network drops mid-submit, a stale action after a deploy) shows the generic error under the
// switch instead of reaching the error boundary, and the switch goes back to its old value.
import { featureSwitchesMessages } from "@softure-ai/feature-switches";
import { SwitchPanel } from "@softure-ai/feature-switches/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const en = featureSwitchesMessages.en;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SwitchPanel with a rejected save", () => {
  it("shows the generic error and keeps the old value", async () => {
    const row = { name: "billing.checkout_enabled", label: "Checkout", description: null, isEnabled: false, isLocked: false, note: "Default value." };
    render(<SwitchPanel switches={[row]} action={() => Promise.reject(new TypeError("Failed to fetch"))} messages={en} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Checkout" }));
      await Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toBe(en.errors.core.unexpected);
    expect(screen.getByRole("switch", { name: "Checkout" })).toHaveProperty("checked", false);
    expect(console.error).toHaveBeenCalled();
  });
});
