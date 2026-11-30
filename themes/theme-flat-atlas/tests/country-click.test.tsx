// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CountryChip } from "../src/index.js";
import { WORLD_GRATICULE_PATH } from "../src/map/world-110m.js";
import { WorldMap } from "../src/world-map.js";

afterEach(() => {
  cleanup();
});

describe("CountryChip click", () => {
  it("stays a span with no button when it has no onClick", () => {
    const view = render(<CountryChip code="PT" name="Portugal" />);
    const chip = view.container.querySelector('[data-slot="country-chip"]');
    expect(chip?.tagName).toBe("SPAN");
    expect(view.container.querySelector("button")).toBeNull();
  });

  it("is a named button that calls onClick and shows a focus ring", () => {
    const onClick = vi.fn();
    const view = render(<CountryChip code="PT" name="Portugal" status="planned" onClick={onClick} />);
    const chip = view.getByRole("button", { name: "PT Portugal" });
    expect(chip.getAttribute("type")).toBe("button");
    expect(chip.getAttribute("data-slot")).toBe("country-chip");
    expect(chip.className).toContain("cursor-pointer");
    expect(chip.className).toContain("focus-visible:outline-accent");
    expect(chip.className).toContain("border-dashed");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

function renderMap(onCountryClick?: (id: string) => void) {
  const view = render(
    <WorldMap
      label="map"
      countries={{ "616": "visited" }}
      places={[{ key: "warsaw", longitude: 21, latitude: 52.2, status: "visited", label: "Warsaw" }]}
      onCountryClick={onCountryClick === undefined ? undefined : (id) => { onCountryClick(id); }}
    />,
  );
  const poland = view.container.querySelector<SVGPathElement>('path[data-id="616"]');
  const svg = view.container.querySelector("svg");
  if (poland === null || svg === null) throw new Error("WorldMap did not render its countries");
  return { view, poland, svg };
}

describe("WorldMap onCountryClick", () => {
  it("hands back the numeric id of the clicked country", () => {
    const onCountryClick = vi.fn();
    const { poland } = renderMap(onCountryClick);
    fireEvent.click(poland);
    expect(onCountryClick).toHaveBeenCalledTimes(1);
    expect(onCountryClick).toHaveBeenCalledWith("616");
  });

  it("calls nothing for the sea, a shape without an id or a pin", () => {
    const onCountryClick = vi.fn();
    const { view, svg } = renderMap(onCountryClick);
    fireEvent.click(svg);
    const unnamed = [...svg.querySelectorAll("path:not([data-id])")].filter((path) => path.getAttribute("d") !== WORLD_GRATICULE_PATH);
    expect(unnamed.length).toBeGreaterThan(0);
    for (const shape of unnamed) fireEvent.click(shape);
    fireEvent.click(view.getByRole("button", { name: "Warsaw" }));
    expect(onCountryClick).not.toHaveBeenCalled();
  });

  it("shows a pointer over countries only while the handler is set", () => {
    expect(renderMap(vi.fn()).poland.getAttribute("class")).toContain("cursor-pointer");
    cleanup();
    expect(renderMap().poland.getAttribute("class")).not.toContain("cursor-pointer");
  });
});
