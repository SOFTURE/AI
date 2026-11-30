// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "../../src/ui/alert-dialog.js";

afterEach(cleanup);

function readClasses(element: Element): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/);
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
