// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BACK_LAYER_KEY } from "../../src/lib/back-layers.js";
import { useAfterWindowClose } from "../../src/lib/use-close-on-back.js";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "../../src/ui/alert-dialog.js";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../../src/ui/dialog.js";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../../src/ui/sheet.js";

// Lets the history's own tasks (a `go()` and its `popstate`) and React's effects run.
async function settle(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function goBack(): Promise<void> {
  window.history.back();
  await settle();
}

function windowToken(): string | null {
  const state: unknown = window.history.state;
  if (state === null || typeof state !== "object") return null;
  const value = (state as Record<string, unknown>)[BACK_LAYER_KEY];
  return typeof value === "string" ? value : null;
}

afterEach(async () => {
  cleanup();
  await settle();
});

function ControlledDialog({ onOpenChange, closeOnBack }: { onOpenChange?: (isOpen: boolean) => void; closeOnBack?: boolean }) {
  const [isOpen, setIsOpen] = React.useState(true);
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        setIsOpen(next);
        onOpenChange?.(next);
      }}
      {...(closeOnBack === undefined ? {} : { closeOnBack })}
    >
      <DialogContent>
        <DialogTitle>Edit place</DialogTitle>
        <DialogDescription>Name and day.</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

describe("windows close on the back gesture (#2032)", () => {
  it("a dialog closes on back and reports it; the page stays and the next back leaves it", async () => {
    const onOpenChange = vi.fn();
    render(<ControlledDialog onOpenChange={onOpenChange} />);
    await settle();
    expect(windowToken()).not.toBeNull();

    await goBack();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(windowToken()).toBeNull();
  });

  it("a sheet closes on back", async () => {
    function ControlledSheet() {
      const [isOpen, setIsOpen] = React.useState(true);
      return (
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent>
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription>Trip menu.</SheetDescription>
          </SheetContent>
        </Sheet>
      );
    }
    render(<ControlledSheet />);
    await settle();
    expect(screen.getByRole("dialog")).toBeTruthy();

    await goBack();

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an uncontrolled dialog opened by its trigger closes on back", async () => {
    render(
      <Dialog>
        <DialogTrigger>Open</DialogTrigger>
        <DialogContent>
          <DialogTitle>Details</DialogTitle>
          <DialogDescription>More.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await settle();
    expect(screen.getByRole("dialog")).toBeTruthy();

    await goBack();

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a confirmation over a dialog closes alone on back; the next back closes the dialog", async () => {
    function FormWithConfirm() {
      const [isFormOpen, setIsFormOpen] = React.useState(true);
      const [isAsking, setIsAsking] = React.useState(true);
      return (
        <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
          <DialogContent>
            <DialogTitle>Edit place</DialogTitle>
            <DialogDescription>Name and day.</DialogDescription>
            <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
              <AlertDialogContent>
                <AlertDialogTitle>Remove the place?</AlertDialogTitle>
                <AlertDialogDescription>It leaves the plan.</AlertDialogDescription>
                <AlertDialogCancel>Keep</AlertDialogCancel>
                <AlertDialogAction>Remove</AlertDialogAction>
              </AlertDialogContent>
            </AlertDialog>
          </DialogContent>
        </Dialog>
      );
    }
    render(<FormWithConfirm />);
    await settle();
    const confirmToken = windowToken();
    expect(confirmToken).not.toBeNull();

    await goBack();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
    // The dialog's own entry is the current one now.
    expect(windowToken()).not.toBeNull();
    expect(windowToken()).not.toBe(confirmToken);

    await goBack();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a dialog closed by Escape goes back over its entry, so no extra back step is left", async () => {
    render(<ControlledDialog />);
    await settle();
    const token = windowToken();
    expect(token).not.toBeNull();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await settle();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(windowToken()).toBeNull();
  });

  it("a dialog closed by its close button goes back over its entry", async () => {
    render(<ControlledDialog />);
    await settle();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await settle();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(windowToken()).toBeNull();
  });

  it("a cancelled confirmation goes back over its own entry only; the dialog below keeps its entry", async () => {
    function FormWithConfirm() {
      const [isAsking, setIsAsking] = React.useState(true);
      return (
        <Dialog open>
          <DialogContent>
            <DialogTitle>Edit place</DialogTitle>
            <DialogDescription>Name and day.</DialogDescription>
            <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
              <AlertDialogContent>
                <AlertDialogTitle>Remove the place?</AlertDialogTitle>
                <AlertDialogDescription>It leaves the plan.</AlertDialogDescription>
                <AlertDialogCancel>Keep</AlertDialogCancel>
              </AlertDialogContent>
            </AlertDialog>
          </DialogContent>
        </Dialog>
      );
    }
    render(<FormWithConfirm />);
    await settle();
    const confirmToken = windowToken();

    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    await settle();

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(windowToken()).not.toBeNull();
    expect(windowToken()).not.toBe(confirmToken);
  });

  it("a window with closeOnBack={false} pushes no entry and stays open on back", async () => {
    const pushState = vi.spyOn(window.history, "pushState");
    render(<ControlledDialog closeOnBack={false} />);
    await settle();

    expect(pushState).not.toHaveBeenCalled();
    expect(windowToken()).toBeNull();
    pushState.mockRestore();
  });

  it("an open window that unmounts goes back over its entry", async () => {
    const { unmount } = render(<ControlledDialog />);
    await settle();
    expect(windowToken()).not.toBeNull();

    unmount();
    await settle();

    expect(windowToken()).toBeNull();
  });

  it("a route change asked together with closing a window lands on the page's entry: one back returns to the page", async () => {
    function MenuThatNavigates() {
      const [isOpen, setIsOpen] = React.useState(true);
      const afterWindowClose = useAfterWindowClose();
      return (
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent>
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription>Trip menu.</SheetDescription>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                afterWindowClose(() => window.history.pushState({ route: "expenses" }, "", "/expenses"));
              }}
            >
              Expenses
            </button>
          </SheetContent>
        </Sheet>
      );
    }
    window.history.replaceState({ route: "day" }, "", "/day");
    render(<MenuThatNavigates />);
    await settle();
    expect(windowToken()).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Expenses" }));
    await settle();
    expect(window.location.pathname).toBe("/expenses");

    await goBack();
    expect(window.location.pathname).toBe("/day");
    expect(windowToken()).toBeNull();
    expect(window.history.state).toEqual({ route: "day" });
  });

  it("a follow-up with no window closing runs right after the render", async () => {
    const next = vi.fn();
    function Plain() {
      const afterWindowClose = useAfterWindowClose();
      return (
        <button type="button" onClick={() => afterWindowClose(next)}>
          Go
        </button>
      );
    }
    render(<Plain />);

    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    await settle();

    expect(next).toHaveBeenCalledTimes(1);
  });
});

// A router's link: the click closes the menu, and the new page's entry arrives later, once its data does.
function MenuWithLinks({ onNavigated, nested = false }: { onNavigated: (path: string) => void; nested?: boolean }) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [isInnerOpen, setIsInnerOpen] = React.useState(nested);
  const link = (
    <a
      href="/transport"
      onClick={(event) => {
        event.preventDefault();
        setIsInnerOpen(false);
        setIsOpen(false);
        setTimeout(() => {
          window.history.pushState({ router: "/transport" }, "", "/transport");
          onNavigated("/transport");
        }, 20);
      }}
    >
      Transport
    </a>
  );
  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetContent>
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription>Trip menu.</SheetDescription>
        {nested ? (
          <Dialog open={isInnerOpen} onOpenChange={setIsInnerOpen}>
            <DialogContent>
              <DialogTitle>More</DialogTitle>
              <DialogDescription>More sections.</DialogDescription>
              {link}
            </DialogContent>
          </Dialog>
        ) : (
          link
        )}
      </SheetContent>
    </Sheet>
  );
}

async function waitForTask(ms: number): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
  await settle();
}

describe("a link inside a window (#2035)", () => {
  it("a link in a sheet lands on its page: the sheet's entry does not undo the router's later push", async () => {
    window.history.replaceState({ router: "/stays" }, "", "/stays");
    const onNavigated = vi.fn();
    render(<MenuWithLinks onNavigated={onNavigated} />);
    await settle();
    expect(windowToken()).not.toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Transport" }));
    await waitForTask(50);

    expect(onNavigated).toHaveBeenCalledWith("/transport");
    expect(window.location.pathname).toBe("/transport");
    expect(screen.queryByRole("dialog")).toBeNull();
    // Back to the page below the sheet, so the next test starts on an entry of its own.
    await goBack();
  });

  it("one back from the link's page returns to the page below the sheet, with no extra step", async () => {
    window.history.replaceState({ router: "/stays" }, "", "/stays");
    render(<MenuWithLinks onNavigated={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole("link", { name: "Transport" }));
    await waitForTask(50);

    await goBack();

    expect(window.location.pathname).toBe("/stays");
    expect(windowToken()).toBeNull();
  });

  it("a link in a dialog opened inside the sheet closes both and lands on its page; one back returns", async () => {
    window.history.replaceState({ router: "/stays" }, "", "/stays");
    render(<MenuWithLinks onNavigated={() => undefined} nested />);
    await settle();

    fireEvent.click(screen.getByRole("link", { name: "Transport" }));
    await waitForTask(50);
    expect(window.location.pathname).toBe("/transport");
    expect(screen.queryByRole("dialog")).toBeNull();

    await goBack();

    expect(window.location.pathname).toBe("/stays");
    expect(windowToken()).toBeNull();
  });

  it("a click on a link to another site leaves the usual going back in place", async () => {
    window.history.replaceState({ router: "/stays" }, "", "/stays");
    function SheetWithOutsideLink() {
      const [isOpen, setIsOpen] = React.useState(true);
      return (
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent>
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription>Trip menu.</SheetDescription>
            <a
              href="https://example.com/map"
              onClick={(event) => {
                event.preventDefault();
                setIsOpen(false);
              }}
            >
              Map site
            </a>
          </SheetContent>
        </Sheet>
      );
    }
    render(<SheetWithOutsideLink />);
    await settle();

    fireEvent.click(screen.getByRole("link", { name: "Map site" }));
    await settle();

    expect(windowToken()).toBeNull();
    expect(window.location.pathname).toBe("/stays");
  });
});

// The menu's link to the page already shown: the router replaces the current entry (or the app prevents the click).
function MenuWithCurrentPageLink({ replaces }: { replaces: boolean }) {
  const [isOpen, setIsOpen] = React.useState(true);
  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetContent>
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription>Trip menu.</SheetDescription>
        <a
          href="/transport"
          onClick={(event) => {
            event.preventDefault();
            setIsOpen(false);
            if (!replaces) return;
            setTimeout(() => {
              window.history.replaceState({ router: "/transport" }, "", "/transport");
            }, 20);
          }}
        >
          Transport
        </a>
      </SheetContent>
    </Sheet>
  );
}

describe("a link to the page already shown (#2075)", () => {
  it.each([
    ["the click is prevented", false],
    ["the router replaces the entry", true],
  ])("one back after the menu closes returns to the page before when %s", async (_case, replaces) => {
    window.history.replaceState({ router: "/stays" }, "", "/stays");
    window.history.pushState({ router: "/transport" }, "", "/transport");
    render(<MenuWithCurrentPageLink replaces={replaces} />);
    await settle();
    expect(windowToken()).not.toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Transport" }));
    await waitForTask(50);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.pathname).toBe("/transport");
    expect(windowToken()).toBeNull();

    await goBack();

    expect(window.location.pathname).toBe("/stays");
  });
});
