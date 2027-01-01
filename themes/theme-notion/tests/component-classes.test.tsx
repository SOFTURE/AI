import { CircleCheck } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COMPONENT_CLASSES } from "../src/component-classes.js";
import { Badge, Button, SortableItem, SortableList, Status } from "../src/index.js";

// Issue 2176: a list screen repeats these components per row, so each one's `class` stays short. The look lives in
// the theme's component classes; these ceilings keep a utility list from growing back into the markup unnoticed.
// The issue's budget for a default variant; a variant with a colour, a wrap or a long size name adds one class each.
const MAX_CLASS_LENGTH = 60;
const MAX_VARIANT_CLASS_LENGTH = 80;

/** The `class` attribute of the element with the given `data-slot` in rendered markup. */
function readClass(html: string, slot: string): string {
  const element = new RegExp(`<[a-z]+ [^>]*data-slot="${slot}"[^>]*>`).exec(html)?.[0] ?? "";
  const classes = / class="([^"]*)"/.exec(element)?.[1];
  if (classes === undefined) throw new Error(`no class on data-slot="${slot}" in ${html}`);
  return classes;
}

describe("component class length (issue 2176)", () => {
  it.each([
    ["badge", renderToStaticMarkup(<Badge>New</Badge>), "notion-badge notion-badge-default", MAX_CLASS_LENGTH],
    [
      "badge",
      renderToStaticMarkup(<Badge variant="tag" color="green" wrap>Paid</Badge>),
      "notion-badge notion-badge-tag notion-badge-color-green notion-badge-wrap",
      MAX_VARIANT_CLASS_LENGTH,
    ],
    ["status", renderToStaticMarkup(<Status color="green" icon={CircleCheck}>Paid</Status>), "notion-badge notion-badge-ghost notion-status text-green", MAX_CLASS_LENGTH],
    ["button", renderToStaticMarkup(<Button>Save</Button>), "notion-btn notion-btn-default notion-btn-size-default", MAX_CLASS_LENGTH],
    [
      "button",
      renderToStaticMarkup(<Button variant="outline" size="touch-compact">Save</Button>),
      "notion-btn notion-btn-outline notion-btn-size-touch-compact",
      MAX_VARIANT_CLASS_LENGTH,
    ],
    [
      "sortable-item",
      renderToStaticMarkup(
        <SortableList label="Places" items={["a"]} onReorder={() => undefined}>
          <SortableItem id="a">Museum</SortableItem>
        </SortableList>,
      ),
      "group/sortable-item notion-sortable-item",
      MAX_CLASS_LENGTH,
    ],
  ] as const)("%s renders its component classes (case %#)", (slot, html, expected, maxLength) => {
    const classes = readClass(html, slot);

    expect(classes).toBe(expected);
    expect(classes.length).toBeLessThanOrEqual(maxLength);
  });

  it("keeps a caller's class after the component classes", () => {
    expect(readClass(renderToStaticMarkup(<Button className="w-full">Save</Button>), "button")).toBe(
      "notion-btn notion-btn-default notion-btn-size-default w-full",
    );
  });

  it("names every component class once, a base before its variants", () => {
    const names = COMPONENT_CLASSES.map(([name]) => name);

    expect(new Set(names).size).toBe(names.length);
    for (const base of ["notion-badge", "notion-btn"]) {
      const variants = names.filter((name) => name.startsWith(`${base}-`));
      expect(variants.length).toBeGreaterThan(0);
      expect(variants.every((name) => names.indexOf(name) > names.indexOf(base))).toBe(true);
    }
    expect(names.indexOf("notion-status")).toBeGreaterThan(names.indexOf("notion-badge-wrap"));
  });
});
