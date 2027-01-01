// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { readLook } from "../component-classes.js";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../src/ui/alert-dialog.js";

afterEach(cleanup);

function readClasses(element: Element): string[] {
  return readLook(element).split(/\s+/);
}

describe("AlertDialog buttons", () => {
  it("draw the touch-compact size: 44 px below md, the pointer size from md", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Delete the file?</AlertDialogTitle>
          <AlertDialogDescription>It cannot be undone.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel size="touch-compact">Cancel</AlertDialogCancel>
            <AlertDialogAction size="touch-compact">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    for (const name of ["Cancel", "Delete"]) {
      const button = screen.getByRole("button", { name });

      expect(button.getAttribute("data-size")).toBe("touch-compact");
      expect(readClasses(button)).toEqual(expect.arrayContaining(["h-touch-target", "md:h-7", "md:px-2.5"]));
    }
  });
});

describe("AlertDialogBody", () => {
  it("scrolls between a header and a footer kept in view, the content capped at the viewport's gutter", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send 3 items to work?</AlertDialogTitle>
            <AlertDialogDescription>Each item goes to its project.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogBody>
            <ul>
              <li>First</li>
            </ul>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction>Send</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    const content = screen.getByRole("alertdialog");
    const body = content.querySelector('[data-slot="alert-dialog-body"]');
    const header = content.querySelector('[data-slot="alert-dialog-header"]');
    const footer = content.querySelector('[data-slot="alert-dialog-footer"]');

    expect(readClasses(content)).toEqual(
      expect.arrayContaining([
        "grid",
        "has-data-[slot=alert-dialog-body]:flex",
        "has-data-[slot=alert-dialog-body]:max-h-[calc(100dvh-2rem)]",
        "has-data-[slot=alert-dialog-body]:flex-col",
      ]),
    );
    expect(body).not.toBeNull();
    expect(readClasses(body as Element)).toEqual(
      expect.arrayContaining(["-mx-6", "-my-1", "min-h-0", "flex-1", "overflow-y-auto", "px-6", "py-1"]),
    );
    expect(readClasses(header as Element)).toContain("shrink-0");
    expect(readClasses(footer as Element)).toContain("shrink-0");
  });

  it("leaves an alert without a body at its height by content", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Delete the file?</AlertDialogTitle>
          <AlertDialogDescription>It cannot be undone.</AlertDialogDescription>
        </AlertDialogContent>
      </AlertDialog>,
    );

    const classes = readClasses(screen.getByRole("alertdialog"));

    expect(classes).toContain("grid");
    expect(classes.some((name) => name.startsWith("max-h-") || name.startsWith("overflow-"))).toBe(false);
  });
});
