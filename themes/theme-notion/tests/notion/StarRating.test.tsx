// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { renderToStaticMarkup } from "../component-classes.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StarRating } from "../../src/notion/StarRating.js";

afterEach(() => {
  cleanup();
});

function readFilled(container: HTMLElement): number {
  return container.querySelectorAll('svg[data-filled="true"]').length;
}

function ControlledPicker({ initial, onChange }: { readonly initial: number | null; readonly onChange?: (value: number | null) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <StarRating
      value={value}
      label="Your rating"
      isClearable
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe("StarRating, read only (#2038)", () => {
  it("is one image named by its value, with the given stars filled in yellow and the rest muted", () => {
    const html = renderToStaticMarkup(<StarRating value={4} />);

    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="4 of 5 stars"');
    expect(html).toContain('data-value="4"');
    expect(html.match(/data-filled="true"/g)?.length).toBe(4);
    expect(html.match(/<svg/g)?.length).toBe(5);
    expect(html).toContain("fill-yellow text-yellow");
    expect(html).toContain("text-muted-foreground");
    expect(html).not.toContain("<button");
  });

  it("says no stars yet for null, with none filled and no value mark", () => {
    const html = renderToStaticMarkup(<StarRating value={null} />);

    expect(html).toContain('aria-label="No stars yet"');
    expect(html).not.toContain("data-value");
    expect(html).not.toContain('data-filled="true"');
  });

  it("draws a value out of range or not whole rounded into 1 to max", () => {
    expect(renderToStaticMarkup(<StarRating value={9} />)).toContain('aria-label="5 of 5 stars"');
    expect(renderToStaticMarkup(<StarRating value={0} />)).toContain('aria-label="1 of 5 stars"');
    expect(renderToStaticMarkup(<StarRating value={3.6} />)).toContain('aria-label="4 of 5 stars"');
    expect(renderToStaticMarkup(<StarRating value={Number.NaN} />)).toContain('aria-label="No stars yet"');
  });

  it("takes another max and the app's own texts", () => {
    const html = renderToStaticMarkup(<StarRating value={2} max={3} messages={{ value: "{value} z {max} gwiazdek" }} />);

    expect(html).toContain('aria-label="2 z 3 gwiazdek"');
    expect(html.match(/<svg/g)?.length).toBe(3);
  });
});

describe("StarRating, picker (#2038)", () => {
  it("is a radio group named by its label, one star checked and in the tab order", () => {
    render(<StarRating value={3} label="Your rating" onValueChange={() => undefined} />);

    const group = screen.getByRole("radiogroup", { name: "Your rating" });
    const stars = screen.getAllByRole("radio");
    expect(group.getAttribute("data-value")).toBe("3");
    expect(stars.map((star) => star.getAttribute("aria-label"))).toEqual(["1 of 5 stars", "2 of 5 stars", "3 of 5 stars", "4 of 5 stars", "5 of 5 stars"]);
    expect(stars.map((star) => star.getAttribute("aria-checked"))).toEqual(["false", "false", "true", "false", "false"]);
    expect(stars.map((star) => star.tabIndex)).toEqual([-1, -1, 0, -1, -1]);
    expect(readFilled(group)).toBe(3);
  });

  it("puts the first star in the tab order when none is given", () => {
    render(<StarRating value={null} label="Your rating" onValueChange={() => undefined} />);

    expect(screen.getAllByRole("radio").map((star) => star.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it("picks a star by click and tells the app", () => {
    const onChange = vi.fn();
    const { container } = render(<ControlledPicker initial={null} onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "4 of 5 stars" }));

    expect(onChange).toHaveBeenCalledWith(4);
    expect(readFilled(container)).toBe(4);
    expect(screen.getByRole("radio", { name: "4 of 5 stars" }).getAttribute("aria-checked")).toBe("true");
  });

  it("moves the choice with the arrow keys, Home and End, never past the ends", () => {
    const onChange = vi.fn();
    render(<ControlledPicker initial={2} onChange={onChange} />);

    fireEvent.keyDown(screen.getByRole("radio", { name: "2 of 5 stars" }), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "3 of 5 stars" }), { key: "End" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "5 of 5 stars" }), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "5 of 5 stars" }), { key: "Home" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "1 of 5 stars" }), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("radio", { name: "1 of 5 stars" }), { key: "a" });

    expect(onChange.mock.calls.map(([value]: unknown[]) => value)).toEqual([3, 5, 5, 1, 1]);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "1 of 5 stars" }));
  });

  it("previews the stars up to the hovered one and drops the preview when the pointer leaves", () => {
    const { container } = render(<StarRating value={1} label="Your rating" onValueChange={() => undefined} />);
    const group = screen.getByRole("radiogroup");

    fireEvent.pointerEnter(screen.getByRole("radio", { name: "4 of 5 stars" }));
    expect(readFilled(container)).toBe(4);
    fireEvent.pointerLeave(group);
    expect(readFilled(container)).toBe(1);
  });

  it("clears to null with the clear button, which shows only while stars are given", () => {
    const onChange = vi.fn();
    render(<ControlledPicker initial={2} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Clear the stars" }));

    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("button", { name: "Clear the stars" })).toBeNull();
    expect(screen.getAllByRole("radio").every((star) => star.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("names its stars with the app's own text, numbers filled in", () => {
    render(<StarRating value={null} label="Ocena" max={3} messages={{ star: "{value} z {max}" }} onValueChange={() => undefined} />);

    expect(screen.getAllByRole("radio").map((star) => star.getAttribute("aria-label"))).toEqual(["1 z 3", "2 z 3", "3 z 3"]);
  });

  it("has no clear button unless asked", () => {
    render(<StarRating value={2} label="Your rating" onValueChange={() => undefined} />);

    expect(screen.queryByRole("button", { name: "Clear the stars" })).toBeNull();
  });

  it("gives 44 px targets with size touch and compact ones by default", () => {
    const touch = renderToStaticMarkup(<StarRating value={2} label="Your rating" size="touch" isClearable onValueChange={() => undefined} />);
    const compact = renderToStaticMarkup(<StarRating value={2} label="Your rating" onValueChange={() => undefined} />);

    expect(touch.match(/size-touch-target/g)?.length).toBe(6);
    expect(compact).not.toContain("size-touch-target");
    expect(compact).toContain("size-6");
  });

  it("changes nothing while disabled", () => {
    const onChange = vi.fn();
    render(<StarRating value={2} label="Your rating" disabled onValueChange={onChange} />);

    const stars = screen.getAllByRole("radio");
    fireEvent.click(stars[4] as HTMLElement);

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("radiogroup").getAttribute("aria-disabled")).toBe("true");
    expect(stars.every((star) => (star as HTMLButtonElement).disabled)).toBe(true);
  });
});
