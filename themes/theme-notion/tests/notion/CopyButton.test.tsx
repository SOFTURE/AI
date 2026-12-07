// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CopyButton } from "../../src/notion/CopyButton.js";

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CopyButton", () => {
  it("renders a secondary button that says Copy, with a hidden icon and no value in its name", () => {
    const html = renderToStaticMarkup(<CopyButton value="https://example.test/api/mcp" />);

    expect(html.startsWith("<button")).toBe(true);
    expect(html).toContain('data-slot="copy-button"');
    expect(html).toContain('data-variant="secondary"');
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<span aria-live="polite">Copy</span>');
    expect(html).not.toContain("example.test");
    expect(html).not.toContain("data-copied");
    expect(html).toContain('data-copy-state="idle"');
  });

  it("writes the value, says Copied, tells the app, then goes back after two seconds", async () => {
    vi.useFakeTimers();
    writeText.mockResolvedValue(undefined);
    const onCopied = vi.fn();
    render(<CopyButton value="https://example.test/api/mcp" label="Copy the URL" copiedLabel="URL copied" onCopied={onCopied} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy the URL" }));
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith("https://example.test/api/mcp");
    expect(onCopied).toHaveBeenCalledTimes(1);
    const button = screen.getByRole("button", { name: "URL copied" });
    expect(button.dataset["copied"]).toBe("");

    act(() => {
      vi.advanceTimersByTime(2000); // the button's fixed reset delay
    });
    expect(screen.getByRole("button", { name: "Copy the URL" }).dataset["copied"]).toBeUndefined();
  });

  it("says Copied in English when the app gives no word", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyButton value="x" />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Copied" })).toBeDefined();
  });

  it("says Copy failed when the browser refuses the write, tells the app, then goes back after two seconds", async () => {
    vi.useFakeTimers();
    writeText.mockRejectedValue(new Error("denied"));
    const onCopied = vi.fn();
    const onCopy = vi.fn();
    render(<CopyButton value="secret-free value" onCopied={onCopied} onCopy={onCopy} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await Promise.resolve();
    });

    expect(onCopied).not.toHaveBeenCalled();
    expect(onCopy).toHaveBeenCalledExactlyOnceWith("failed");
    const button = screen.getByRole("button", { name: "Copy failed" });
    expect(button.dataset["copyState"]).toBe("failed");
    expect(button.dataset["copied"]).toBeUndefined();
    expect(button.querySelector(".lucide-copy-x")).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2000); // the button's fixed reset delay
    });
    expect(screen.getByRole("button", { name: "Copy" }).dataset["copyState"]).toBe("idle");
  });

  it("says the app's failed label when the page has no clipboard", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    const onCopy = vi.fn();
    render(<CopyButton value="x" failedLabel="Copy by hand" onCopy={onCopy} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await Promise.resolve();
    });

    expect(onCopy).toHaveBeenCalledExactlyOnceWith("failed");
    expect(screen.getByRole("button", { name: "Copy by hand" }).dataset["copyState"]).toBe("failed");
  });

  it("tells the app a copied outcome", async () => {
    writeText.mockResolvedValue(undefined);
    const onCopy = vi.fn();
    render(<CopyButton value="x" onCopy={onCopy} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await Promise.resolve();
    });

    expect(onCopy).toHaveBeenCalledExactlyOnceWith("copied");
    expect(screen.getByRole("button", { name: "Copied" }).dataset["copyState"]).toBe("copied");
  });

  it("shows only the icon when icon-only, named and announced by the hidden current label", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyButton value="x" label="Copy address" isIconOnly />);

    const button = screen.getByRole("button", { name: "Copy address" });
    expect(button.dataset["size"]).toBe("icon");
    expect(button.getAttribute("aria-label")).toBeNull();
    const text = button.querySelector("[aria-live='polite']");
    expect(text?.className).toBe("sr-only");

    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Copied" }).querySelector("[aria-live='polite']")?.textContent).toBe("Copied");
  });

  it("keeps the app's size when icon-only", () => {
    const html = renderToStaticMarkup(<CopyButton value="x" isIconOnly size="icon-touch-compact" variant="ghost" />);

    expect(html).toContain('data-size="icon-touch-compact"');
    expect(html).toContain('data-variant="ghost"');
    expect(html).toContain('<span aria-live="polite" class="sr-only">Copy</span>');
  });

  it("keeps the app's variant, size and classes", () => {
    const html = renderToStaticMarkup(<CopyButton value="x" variant="outline" size="sm" className="w-full" />);

    expect(html).toContain('data-variant="outline"');
    expect(html).toContain('data-size="sm"');
    expect(html).toContain("w-full");
  });
});
