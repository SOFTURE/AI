// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetDeferredToastForTest } from "../../src/deferred/toast-store.js";
import { DeferredToaster, deferredToast } from "../../src/index.js";

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("../../src/deferred/toast-stack.js", async (importOriginal) => {
  loads.count += 1;
  return await importOriginal();
});

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetDeferredToastForTest();
});
afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.unstubAllGlobals();
});

function readToasts(): string[] {
  return [...document.querySelectorAll("[data-sonner-toast] [data-title]")].map((title) => title.textContent);
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("DeferredToaster and deferredToast", () => {
  it("renders nothing and loads no toast stack while no toast was asked", async () => {
    const before = loads.count;
    const { container } = render(<DeferredToaster position="bottom-center" />);
    await settle();

    expect(container.innerHTML).toBe("");
    expect(document.querySelector("[data-sonner-toaster]")).toBeNull();
    expect(loads.count).toBe(before);
  });

  it("shows a toast asked before the stack loaded, with its description", async () => {
    render(<DeferredToaster />);
    act(() => {
      deferredToast("Upload resumed", { description: "clip.mp4" });
    });

    await waitFor(() => {
      expect(readToasts()).toEqual(["Upload resumed"]);
    });
    expect(screen.getByText("clip.mp4")).toBeDefined();
  });

  it("shows the toasts asked before the load in the order asked", async () => {
    render(<DeferredToaster />);
    act(() => {
      deferredToast("first");
      deferredToast.success("second");
      deferredToast.error("third");
    });

    await waitFor(() => {
      expect(readToasts().sort()).toEqual(["first", "second", "third"]);
    });
    const kinds = [...document.querySelectorAll("[data-sonner-toast]")].map((item) => `${item.querySelector("[data-title]")?.textContent ?? ""}: ${item.getAttribute("data-type") ?? "plain"}`);
    expect(kinds.sort()).toEqual(["first: plain", "second: success", "third: error"]);
    // Sonner puts the newest toast first.
    expect(readToasts()).toEqual(["third", "second", "first"]);
  });

  it("shows a toast asked before any toaster mounted, once one mounts", async () => {
    act(() => {
      deferredToast.info("asked early");
    });
    render(<DeferredToaster />);

    await waitFor(() => {
      expect(readToasts()).toEqual(["asked early"]);
    });
  });

  it("shows a toast asked after the load at once, by its kind", async () => {
    render(<DeferredToaster />);
    act(() => {
      deferredToast("opens the stack");
    });
    await waitFor(() => {
      expect(readToasts()).toEqual(["opens the stack"]);
    });

    act(() => {
      deferredToast.warning("at once");
    });
    await waitFor(() => {
      expect(document.querySelector('[data-sonner-toast][data-type="warning"] [data-title]')?.textContent).toBe("at once");
    });
  });

  it("passes the toaster's props to the stack", async () => {
    render(<DeferredToaster position="bottom-center" />);
    act(() => {
      deferredToast("placed");
    });

    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-y-position")).toBe("bottom");
    });
    expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-x-position")).toBe("center");
  });

  it("keeps a toast asked while no toaster is mounted for the next one", async () => {
    const first = render(<DeferredToaster />);
    act(() => {
      deferredToast("one");
    });
    await waitFor(() => {
      expect(readToasts()).toEqual(["one"]);
    });
    first.unmount();
    toast.dismiss();

    act(() => {
      deferredToast("asked in between");
    });
    render(<DeferredToaster />);

    await waitFor(() => {
      expect(readToasts()).toContain("asked in between");
    });
  });
});
