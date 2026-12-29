// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resetSidebarTooltipForTest } from "../../src/deferred/sidebar-tooltip-store.js";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../src/index.js";
import { installDomShims } from "../gallery/dom.js";

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("../../src/deferred/sidebar-menu-tooltip.js", async (importOriginal) => {
  loads.count += 1;
  return await importOriginal();
});

beforeAll(installDomShims);
beforeEach(() => {
  document.cookie = "sidebar_state=; max-age=0; path=/";
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  resetSidebarTooltipForTest();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderMenu(defaultOpen: boolean) {
  return render(
    <SidebarProvider defaultOpen={defaultOpen}>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="Projects">Projects page</SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={{ children: "Reports", className: "report-label" }}>Reports page</SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton>Plain page</SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarContent>
      </Sidebar>
    </SidebarProvider>,
  );
}

function getButton(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

/** Whether the button is its label's trigger: Radix writes the tooltip's state on a trigger. */
function hasLabel(name: string): boolean {
  return getButton(name).hasAttribute("data-state");
}

async function waitForLabels(): Promise<void> {
  await waitFor(() => {
    expect(hasLabel("Projects page")).toBe(true);
  });
}

describe("the sidebar's labels load when a sidebar first folds to icons", () => {
  it("draws an open sidebar's buttons alone and asks for no label code", async () => {
    const before = loads.count;
    renderMenu(true);
    await act(async () => {
      await Promise.resolve();
    });

    expect(hasLabel("Projects page")).toBe(false);
    expect(loads.count).toBe(before);
  });

  it("shows a folded sidebar's label on hover, once loaded", async () => {
    renderMenu(false);
    expect(hasLabel("Projects page")).toBe(false);
    await waitForLabels();

    fireEvent.pointerMove(getButton("Projects page"));
    await waitFor(() => {
      expect(screen.getAllByText("Projects").length).toBeGreaterThan(0);
    });
    expect(document.querySelector('[data-slot="tooltip-content"]')?.getAttribute("data-side")).toBe("right");
  });

  it("gives the label the props an object carries", async () => {
    renderMenu(false);
    await waitForLabels();

    fireEvent.focus(getButton("Reports page"));
    await waitFor(() => {
      expect(document.querySelector(".report-label")?.textContent).toContain("Reports");
    });
  });

  it("leaves a button without a label alone", async () => {
    renderMenu(false);
    await waitForLabels();

    expect(hasLabel("Plain page")).toBe(false);
  });

  it("keeps the focus on the button that held it when the labels arrive", async () => {
    renderMenu(false);
    const button = getButton("Reports page");
    button.focus();
    expect(document.activeElement).toBe(button);
    await waitForLabels();

    expect(document.activeElement).toBe(getButton("Reports page"));
    expect(document.activeElement).not.toBe(button);
    expect(hasLabel("Reports page")).toBe(true);
  });

  it("loads the labels when an open sidebar folds, and keeps them hidden once it opens again", async () => {
    renderMenu(true);
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    await waitForLabels();

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    fireEvent.focus(getButton("Projects page"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(hasLabel("Projects page")).toBe(true);
    expect(document.querySelector('[data-slot="tooltip-content"]')?.hasAttribute("hidden") ?? true).toBe(true);
  });
});

describe("Tooltip without a provider", () => {
  it("renders and opens with no TooltipProvider above it", async () => {
    render(
      <Tooltip>
        <TooltipTrigger>Bell</TooltipTrigger>
        <TooltipContent>Notifications</TooltipContent>
      </Tooltip>,
    );

    fireEvent.focus(screen.getByRole("button", { name: "Bell" }));
    await waitFor(() => {
      expect(screen.getAllByText("Notifications").length).toBeGreaterThan(0);
    });
  });

  it("uses the provider above it, its delay included", () => {
    vi.useFakeTimers();
    try {
      render(
        <TooltipProvider delayDuration={500}>
          <Tooltip>
            <TooltipTrigger>Bell</TooltipTrigger>
            <TooltipContent>Notifications</TooltipContent>
          </Tooltip>
        </TooltipProvider>,
      );

      fireEvent.pointerMove(screen.getByRole("button", { name: "Bell" }));
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.queryByText("Notifications")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.getAllByText("Notifications").length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
