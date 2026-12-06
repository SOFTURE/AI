// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SIDEBAR_STATE_COOKIE,
  SIDEBAR_STATE_MAX_AGE,
  Sidebar,
  SidebarCollapseToggle,
  SidebarContent,
  SidebarHeader,
  SidebarProvider,
  notionMessages,
  readSidebarDefaultOpen,
} from "../../src/index.js";
import { installDomShims } from "../gallery/dom.js";

beforeAll(installDomShims);
beforeEach(() => {
  document.cookie = "sidebar_state=; max-age=0; path=/";
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function getSidebar(): HTMLElement {
  const sidebar = document.querySelector<HTMLElement>('[data-slot="sidebar"]');
  if (sidebar === null) throw new Error("no sidebar rendered");
  return sidebar;
}

function renderMenu(toggle: Parameters<typeof SidebarCollapseToggle>[0] = {}, defaultOpen = true) {
  return render(
    <SidebarProvider defaultOpen={defaultOpen}>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarCollapseToggle {...toggle} />
        </SidebarHeader>
        <SidebarContent>Pages</SidebarContent>
      </Sidebar>
    </SidebarProvider>,
  );
}

function readIcon(button: HTMLElement): string {
  return button.querySelector("svg")?.getAttribute("class") ?? "";
}

describe("readSidebarDefaultOpen", () => {
  it("folds the menu only for the kept value false", () => {
    expect([undefined, "", "true", "false", "FALSE", "0"].map(readSidebarDefaultOpen)).toEqual([
      true,
      true,
      true,
      false,
      true,
      true,
    ]);
  });

  it("names the cookie the provider keeps, for 400 days", () => {
    expect([SIDEBAR_STATE_COOKIE, SIDEBAR_STATE_MAX_AGE]).toEqual(["sidebar_state", 34_560_000]);
  });
});

describe("SidebarCollapseToggle", () => {
  it("is named for what it does next, with its shortcut and expanded state", () => {
    renderMenu();
    const toggle = screen.getByRole("button", { name: "Collapse menu" });

    expect([
      toggle.dataset["slot"],
      toggle.getAttribute("aria-expanded"),
      toggle.getAttribute("aria-keyshortcuts"),
      readIcon(toggle).includes("lucide-panel-left-close"),
    ]).toEqual(["sidebar-collapse-toggle", "true", "Control+B Meta+B", true]);
  });

  it("folds the menu to icons and unfolds it again", () => {
    renderMenu();

    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    const toggle = screen.getByRole("button", { name: "Expand menu" });
    expect([getSidebar().dataset["state"], toggle.getAttribute("aria-expanded"), readIcon(toggle).includes("lucide-panel-left-open")]).toEqual([
      "collapsed",
      "false",
      true,
    ]);

    fireEvent.click(toggle);
    expect(getSidebar().dataset["state"]).toBe("expanded");
  });

  it("keeps the choice in the shared cookie for 400 days", () => {
    const setCookie = vi.spyOn(document, "cookie", "set");
    renderMenu();

    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));

    expect(setCookie).toHaveBeenCalledWith("sidebar_state=false; path=/; max-age=34560000");
  });

  it("starts as an expand button when the kept state folds the menu", () => {
    renderMenu({}, readSidebarDefaultOpen("false"));

    expect(screen.getByRole("button", { name: "Expand menu" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("takes the app's own labels", () => {
    renderMenu({ collapseLabel: "Fold the menu", expandLabel: "Unfold the menu" });

    fireEvent.click(screen.getByRole("button", { name: "Fold the menu" }));
    expect(screen.getByRole("button", { name: "Unfold the menu" })).toBeTruthy();
  });

  it("hides below md, where the menu is a sheet with its own close", () => {
    renderMenu({ className: "ms-auto" });

    expect((screen.getByRole("button").getAttribute("class") ?? "").split(" ")).toEqual(
      expect.arrayContaining(["max-md:hidden", "ms-auto"]),
    );
  });

  it("calls its own onClick before it toggles", () => {
    const onClick = vi.fn();
    renderMenu({ onClick });

    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    expect([onClick.mock.calls.length, getSidebar().dataset["state"]]).toEqual([1, "collapsed"]);
  });

  it("keeps its default copy in the message dictionary", () => {
    expect([notionMessages.en.sidebar.collapse, notionMessages.en.sidebar.expand]).toEqual(["Collapse menu", "Expand menu"]);
  });
});
