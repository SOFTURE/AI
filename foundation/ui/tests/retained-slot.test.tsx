// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { RetainedSlot, useIsSlotActive } from "../src/index.js";

afterEach(cleanup);

function ActiveState() {
  const isActive = useIsSlotActive();
  return <p data-testid="active">{String(isActive)}</p>;
}

function Draft({ label }: { label: string }) {
  return (
    <>
      <label>
        {label}
        <input name="draft" />
      </label>
      <ActiveState />
    </>
  );
}

function Page({ isActive, children }: { isActive: boolean; children: ReactNode }) {
  return <RetainedSlot isActive={isActive}>{children}</RetainedSlot>;
}

describe("RetainedSlot", () => {
  it("keeps the last children while it is given none", () => {
    const { rerender } = render(<Page isActive>{<Draft label="Review" />}</Page>);
    rerender(<Page isActive={false}>{null}</Page>);
    expect(screen.getByLabelText("Review")).toBeTruthy();
    rerender(<Page isActive={false}>{false}</Page>);
    expect(screen.getByLabelText("Review")).toBeTruthy();
    rerender(<Page isActive={false}>{undefined}</Page>);
    expect(screen.getByLabelText("Review")).toBeTruthy();
  });

  it("renders new children in place, so typed input stays", () => {
    const { rerender } = render(<Page isActive>{<Draft label="Review" />}</Page>);
    fireEvent.change(screen.getByLabelText<HTMLInputElement>("Review"), { target: { value: "typed" } });
    rerender(<Page isActive={false}>{null}</Page>);
    rerender(<Page isActive>{<Draft label="Review again" />}</Page>);
    expect(screen.getByLabelText<HTMLInputElement>("Review again").value).toBe("typed");
    expect(screen.queryByLabelText("Review")).toBeNull();
  });

  it("tells the kept element whether it is shown now", () => {
    const { rerender } = render(<Page isActive>{<Draft label="Review" />}</Page>);
    expect(screen.getByTestId("active").textContent).toBe("true");
    rerender(<Page isActive={false}>{null}</Page>);
    expect(screen.getByTestId("active").textContent).toBe("false");
  });

  it("renders nothing until it is first given children", () => {
    const { container } = render(<Page isActive={false}>{null}</Page>);
    expect(container.innerHTML).toBe("");
  });
});

describe("useIsSlotActive", () => {
  it("is null outside a RetainedSlot", () => {
    render(<ActiveState />);
    expect(screen.getByTestId("active").textContent).toBe("null");
  });
});
