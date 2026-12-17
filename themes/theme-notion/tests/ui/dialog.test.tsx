// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "../../src/ui/button.js";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../src/ui/dialog.js";

afterEach(cleanup);

function readClasses(element: Element | null | undefined): string[] {
  return (element?.getAttribute("class") ?? "").split(/\s+/);
}

function renderDialog(closeButtonSize?: "default" | "touch") {
  render(
    <Dialog open>
      <DialogContent {...(closeButtonSize === undefined ? {} : { closeButtonSize })}>
        <DialogTitle>Rename</DialogTitle>
        <DialogDescription>Pick a new name.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  return readClasses(screen.getByRole("button", { name: "Close" }));
}

describe("DialogContent", () => {
  it("keeps the bare 16 px close icon at the corner by default", () => {
    const classes = renderDialog();

    expect(classes).toEqual(expect.arrayContaining(["top-4", "right-4"]));
    expect(classes).not.toContain("size-touch-target");
  });

  it("draws a 44 x 44 close button centred on the same icon at the touch size", () => {
    const classes = renderDialog("touch");

    expect(classes).toEqual(expect.arrayContaining(["size-touch-target", "top-0.5", "right-0.5", "inline-flex", "items-center", "justify-center"]));
    expect(classes).not.toContain("top-4");
    expect(classes).not.toContain("right-4");
  });
});

function renderSizedDialog(size?: "sm" | "default" | "wide" | "lg" | "form" | "full" | "inset") {
  render(
    <Dialog open>
      <DialogContent {...(size === undefined ? {} : { size })}>
        <DialogTitle>Add a note</DialogTitle>
        <DialogDescription>The note goes under the list.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  return readClasses(document.querySelector('[data-slot="dialog-content"]'));
}

describe("DialogContent size", () => {
  it("caps the dialog at max-w-lg from sm by default", () => {
    const classes = renderSizedDialog();

    expect(classes).toEqual(expect.arrayContaining(["max-w-[calc(100%-2rem)]", "sm:max-w-lg"]));
    expect(classes).not.toContain("lg:max-w-1/2");
  });

  it("draws a wide dialog half the viewport wide from lg, max-w-lg below and the phone gutter", () => {
    const classes = renderSizedDialog("wide");

    expect(classes).toEqual(expect.arrayContaining(["max-w-[calc(100%-2rem)]", "sm:max-w-lg", "lg:max-w-1/2"]));
  });

  it("keeps the default and wide dialogs' height by content, with no height class", () => {
    for (const size of [undefined, "wide"] as const) {
      const classes = renderSizedDialog(size);

      expect(classes.filter((name) => /(^|:)(min-|max-)?h-/.test(name))).toEqual([]);
      expect(classes).toContain("grid");
      cleanup();
    }
  });

  it("centres a large popup with a quarter of the viewport free on every side from lg", () => {
    const classes = renderSizedDialog("lg");

    expect(classes).toEqual(expect.arrayContaining(["lg:max-w-1/2", "lg:h-1/2", "lg:min-h-96", "top-[50%]", "left-[50%]"]));
  });

  it("draws a large popup three quarters of the viewport from sm and inside the phone gutter below", () => {
    const classes = renderSizedDialog("lg");

    expect(classes).toEqual(expect.arrayContaining(["max-w-[calc(100%-2rem)]", "h-[calc(100dvh-2rem)]", "sm:max-w-3/4", "sm:h-3/4"]));
    expect(classes).not.toContain("sm:max-w-lg");
  });

  it("stacks a large popup's content in a column that scrolls inside its fixed height", () => {
    const classes = renderSizedDialog("lg");

    expect(classes).toEqual(expect.arrayContaining(["flex", "flex-col", "overflow-y-auto"]));
    expect(classes).not.toContain("grid");
  });

  it("draws a small popup narrower than the default, its height by content up to the viewport's gutter", () => {
    const classes = renderSizedDialog("sm");

    expect(classes).toEqual(expect.arrayContaining(["max-w-[calc(100%-2rem)]", "sm:max-w-md", "max-h-[calc(100dvh-2rem)]", "overflow-y-auto"]));
    expect(classes).not.toContain("sm:max-w-lg");
    expect(classes).not.toContain("lg:max-w-1/2");
    expect(classes.filter((name) => /(^|:)h-/.test(name))).toEqual([]);
  });

  it("draws a form dialog max-w-2xl from md, max-w-lg from sm and inside the phone gutter below", () => {
    const classes = renderSizedDialog("form");

    expect(classes).toEqual(expect.arrayContaining(["max-w-[calc(100%-2rem)]", "sm:max-w-lg", "md:max-w-2xl"]));
    expect(classes).not.toContain("lg:max-w-1/2");
    expect(classes).not.toContain("sm:max-w-md");
  });

  it("keeps a form dialog's height by content up to the viewport's gutter, scrolling inside", () => {
    const classes = renderSizedDialog("form");

    expect(classes).toEqual(expect.arrayContaining(["grid", "max-h-[calc(100dvh-2rem)]", "overflow-y-auto"]));
    expect(classes.filter((name) => /(^|:)(min-)?h-/.test(name))).toEqual([]);
  });

  it("covers the whole window at the full size, with no translate, no rounding and no width cap", () => {
    const classes = renderSizedDialog("full");

    expect(classes).toEqual(
      expect.arrayContaining(["top-0", "left-0", "w-full", "h-dvh", "max-h-dvh", "max-w-none", "sm:max-w-none", "translate-x-0", "translate-y-0", "rounded-none"]),
    );
    for (const name of ["top-[50%]", "left-[50%]", "translate-x-[-50%]", "translate-y-[-50%]", "rounded-xl", "max-w-[calc(100%-2rem)]", "sm:max-w-lg", "lg:max-w-1/2"]) {
      expect(classes).not.toContain(name);
    }
  });

  it("stacks a full-size dialog's content at the top of a column that scrolls, its footer at the bottom", () => {
    const classes = renderSizedDialog("full");

    expect(classes).toEqual(expect.arrayContaining(["flex", "flex-col", "overflow-y-auto", "[&>[data-slot=dialog-footer]]:mt-auto"]));
    expect(classes).not.toContain("grid");
  });

  it("keeps a full-size dialog's padding box clear of the phone's safe-area insets with transparent borders", () => {
    const classes = renderSizedDialog("full");

    expect(classes).toEqual(
      expect.arrayContaining([
        "border-transparent",
        "border-t-[length:env(safe-area-inset-top)]",
        "border-r-[length:env(safe-area-inset-right)]",
        "border-b-[length:env(safe-area-inset-bottom)]",
        "border-l-[length:env(safe-area-inset-left)]",
        "p-6",
      ]),
    );
  });

  it("keeps every full-size class at the inset size, so it covers the window below lg", () => {
    const full = renderSizedDialog("full");
    cleanup();
    const inset = renderSizedDialog("inset");

    expect(inset).toEqual(expect.arrayContaining(full));
  });

  it("leaves a fifth of the window free on every side of an inset dialog from lg, rounded, its height between the insets", () => {
    const classes = renderSizedDialog("inset");

    expect(classes).toEqual(expect.arrayContaining(["lg:inset-[20%]", "lg:h-auto", "lg:max-h-none", "lg:w-auto", "lg:rounded-xl"]));
  });

  it("keeps the full size free of the inset size's lg classes", () => {
    const classes = renderSizedDialog("full");

    expect(classes.filter((name) => name.startsWith("lg:"))).toEqual([]);
  });

  it("lets the app's className override a size's class", () => {
    render(
      <Dialog open>
        <DialogContent size="lg" className="gap-0 p-0">
          <DialogTitle>Edit</DialogTitle>
          <DialogDescription>Change the fields.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const classes = readClasses(document.querySelector('[data-slot="dialog-content"]'));

    expect(classes).toEqual(expect.arrayContaining(["gap-0", "p-0", "lg:h-1/2"]));
    expect(classes).not.toContain("p-6");
    expect(classes).not.toContain("gap-4");
  });
});

function renderFooter(closeLabel?: string) {
  render(
    <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Add a note</DialogTitle>
        <DialogDescription>The note goes under the list.</DialogDescription>
        <DialogFooter showCloseButton {...(closeLabel === undefined ? {} : { closeLabel })} />
      </DialogContent>
    </Dialog>,
  );
}

describe("DialogFooter close button", () => {
  it("names the button with the app's closeLabel", () => {
    renderFooter("Anuluj");

    expect(screen.getByRole("button").textContent).toBe("Anuluj");
  });

  it("names the button with the package's message by default", () => {
    renderFooter();

    expect(screen.getByRole("button").textContent).toBe("Close");
  });
});

function FormDialog({ onSubmit }: { onSubmit: () => void }) {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Rename</DialogTitle>
        <DialogDescription>Pick a new name.</DialogDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <DialogFooter showCloseButton closeLabel="Cancel">
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

describe("DialogFooter close button in a form", () => {
  it("closes the dialog without submitting the form", () => {
    const onSubmit = vi.fn();
    render(<FormDialog onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a plain button, not a submit button", () => {
    render(<FormDialog onSubmit={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Cancel" }).getAttribute("type")).toBe("button");
  });

  it("comes before the footer's children, cancel then confirm", () => {
    render(<FormDialog onSubmit={vi.fn()} />);
    const footer = document.querySelector('[data-slot="dialog-footer"]');

    expect(Array.from(footer?.children ?? [], (child) => child.textContent)).toEqual(["Cancel", "Save"]);
  });
});

function renderStickyFooter(isSticky?: boolean) {
  render(
    <Dialog open>
      <DialogContent size="form" showCloseButton={false}>
        <DialogTitle>New client</DialogTitle>
        <DialogDescription>Fill in the client's details.</DialogDescription>
        <DialogFooter showCloseButton closeLabel="Cancel" {...(isSticky === undefined ? {} : { sticky: isSticky })}>
          <Button type="submit">Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  );
  return document.querySelector('[data-slot="dialog-footer"]');
}

describe("DialogFooter sticky", () => {
  it("stays at the bottom edge of a scrolling dialog with a top border, bleeding over the content's padding", () => {
    const footer = renderStickyFooter(true);

    expect(readClasses(footer)).toEqual(
      expect.arrayContaining(["sticky", "-bottom-6", "-mx-6", "-mb-6", "border-t", "border-border", "bg-popover", "px-6", "py-4"]),
    );
    expect(footer?.getAttribute("data-sticky")).toBe("true");
  });

  it("keeps the phone column with the primary on top and the row from sm", () => {
    const footer = renderStickyFooter(true);

    expect(readClasses(footer)).toEqual(expect.arrayContaining(["flex", "flex-col-reverse", "sm:flex-row", "sm:justify-end"]));
    expect(Array.from(footer?.children ?? [], (child) => child.textContent)).toEqual(["Cancel", "Create"]);
  });

  it("flows with the content by default", () => {
    const footer = renderStickyFooter();

    expect(readClasses(footer)).not.toContain("sticky");
    expect(readClasses(footer)).not.toContain("border-t");
    expect(footer?.hasAttribute("data-sticky")).toBe(false);
  });
});

const STICKY_HEADER = "peer-data-[sticky=true]/dialog-header:";

function renderStickyHeader(options: { isSticky?: boolean; closeButtonSize?: "default" | "touch" } = {}) {
  const { isSticky, closeButtonSize } = options;
  render(
    <Dialog open>
      <DialogContent size="form" {...(closeButtonSize === undefined ? {} : { closeButtonSize })}>
        <DialogHeader {...(isSticky === undefined ? {} : { sticky: isSticky })}>
          <DialogTitle>Release the package</DialogTitle>
          <DialogDescription>The entry's steps and answers.</DialogDescription>
        </DialogHeader>
        <p>Body</p>
        <DialogFooter sticky showCloseButton closeLabel="Cancel" />
      </DialogContent>
    </Dialog>,
  );
  return {
    header: document.querySelector('[data-slot="dialog-header"]'),
    closeClasses: readClasses(screen.getByRole("button", { name: "Close" })),
  };
}

describe("DialogHeader sticky", () => {
  it("stays at the top edge of a scrolling dialog with a bottom border, bleeding over the content's padding", () => {
    const { header } = renderStickyHeader({ isSticky: true });

    expect(readClasses(header)).toEqual(
      expect.arrayContaining([
        "peer/dialog-header",
        "sticky",
        "-top-6",
        "z-10",
        "row-start-1",
        "col-start-1",
        "-mx-6",
        "-mt-6",
        "border-b",
        "border-border",
        "bg-popover",
        "px-6",
        "py-4",
        "pr-12",
      ]),
    );
    expect(header?.getAttribute("data-sticky")).toBe("true");
  });

  it("keeps the header's column, centred on a phone and left-aligned from sm", () => {
    const { header } = renderStickyHeader({ isSticky: true });

    expect(readClasses(header)).toEqual(expect.arrayContaining(["flex", "flex-col", "gap-2", "text-center", "sm:text-left"]));
  });

  it("flows with the content by default", () => {
    const { header } = renderStickyHeader();

    expect(readClasses(header)).not.toContain("sticky");
    expect(readClasses(header)).not.toContain("border-b");
    expect(readClasses(header)).not.toContain("peer/dialog-header");
    expect(header?.hasAttribute("data-sticky")).toBe(false);
  });

  it("keeps the close button in view above a sticky header, 16 px from the top and right edges", () => {
    const { closeClasses } = renderStickyHeader({ isSticky: true });

    expect(closeClasses).toEqual(
      expect.arrayContaining(
        ["sticky", "z-20", "col-start-1", "row-start-1", "order-first", "self-start", "ml-auto", "right-auto", "-top-2", "-mt-2", "-mr-2", "-mb-6", "h-4"].map(
          (name) => `${STICKY_HEADER}${name}`,
        ),
      ),
    );
    expect(closeClasses).toEqual(expect.arrayContaining(["absolute", "top-4", "right-4"]));
  });

  it("keeps the 44 x 44 touch close button in view at the same 2 px offsets", () => {
    const { closeClasses } = renderStickyHeader({ isSticky: true, closeButtonSize: "touch" });

    expect(closeClasses).toEqual(
      expect.arrayContaining(
        ["sticky", "z-20", "-top-[1.375rem]", "-mt-[1.375rem]", "-mr-[1.375rem]", "-mb-[2.375rem]"].map((name) => `${STICKY_HEADER}${name}`),
      ),
    );
    expect(closeClasses).not.toContain(`${STICKY_HEADER}h-4`);
    expect(closeClasses).not.toContain(`${STICKY_HEADER}-top-2`);
  });
});
