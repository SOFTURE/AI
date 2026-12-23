// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionForm, type ActionResult, INPUT_CLASS, TEXTAREA_CLASS, TextAreaField } from "../src/index.js";
import { type FormReplay, FormReplayProvider } from "../src/ui/form-context.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function getTextarea(html: string): string {
  return html.match(/<textarea [^>]*>[^<]*<\/textarea>/)?.[0] ?? "";
}

function withReplay(replay: Partial<FormReplay>, children: ReactNode) {
  return (
    <FormReplayProvider replay={{ values: {}, fieldErrors: {}, submitCount: 1, hasReplay: true, ...replay }}>{children}</FormReplayProvider>
  );
}

/** Makes every textarea report `height` as its content height, as a browser would after layout. */
function stubScrollHeight(getHeight: (element: HTMLTextAreaElement) => number) {
  vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLTextAreaElement) {
    return getHeight(this);
  });
}

describe("TextAreaField markup", () => {
  it("renders a labelled textarea with the textarea look, three rows by default", () => {
    const html = renderToStaticMarkup(<TextAreaField id="n" name="notes" label="Notes" />);
    expect(html).toContain('<label for="n"');
    const textarea = getTextarea(html);
    expect(textarea).toContain('name="notes"');
    expect(textarea).toContain('rows="3"');
    expect(textarea).toContain(`class="${TEXTAREA_CLASS}"`);
    expect(textarea).not.toContain("required");
  });

  it("passes rows, maxLength, required and placeholder to the textarea", () => {
    const textarea = getTextarea(
      renderToStaticMarkup(<TextAreaField id="n" name="notes" label="Notes" rows={6} maxLength={500} required placeholder="Write here" />),
    );
    expect(textarea).toContain('rows="6"');
    expect(textarea).toContain('maxLength="500"');
    expect(textarea).toContain('required=""');
    expect(textarea).toContain('placeholder="Write here"');
  });

  it("has no fixed height and keeps the input look's frame", () => {
    expect(TEXTAREA_CLASS.split(" ")).not.toContain("sft:h-10");
    expect(INPUT_CLASS.split(" ")).toContain("sft:h-10");
    expect(TEXTAREA_CLASS).toContain("sft:border-border-strong");
    expect(TEXTAREA_CLASS).toContain("sft:font-sans");
  });

  it("starts from defaultValue", () => {
    expect(getTextarea(renderToStaticMarkup(<TextAreaField id="n" name="notes" label="Notes" defaultValue={"a\nb"} />))).toMatch(
      /<textarea [^>]*>a\nb<\/textarea>/,
    );
  });

  it("describes the textarea by its block hint and its error", () => {
    const textarea = getTextarea(renderToStaticMarkup(<TextAreaField id="n" name="notes" label="Notes" hint="h" error="Too long" />));
    expect(textarea).toContain('aria-invalid="true"');
    expect(textarea).toContain('aria-describedby="n-error n-hint"');
  });

  it("takes a class for the textarea slot", () => {
    const textarea = getTextarea(
      renderToStaticMarkup(<TextAreaField id="n" name="notes" label="Notes" classNames={{ textarea: "app-notes" }} unstyled />),
    );
    expect(textarea).toContain('class="app-notes"');
  });
});

describe("TextAreaField replay", () => {
  it("replays the submitted text and the field error of a rejected submit", () => {
    const html = renderToStaticMarkup(
      withReplay(
        { values: { notes: "first\nsecond" }, fieldErrors: { notes: "Too short" } },
        <TextAreaField id="n" name="notes" label="Notes" defaultValue="old" />,
      ),
    );
    expect(getTextarea(html)).toMatch(/>first\nsecond<\/textarea>/);
    expect(html).toContain(">Too short</p>");
  });

  it("shows an explicit error over the replayed one", () => {
    const html = renderToStaticMarkup(
      withReplay({ fieldErrors: { notes: "Replayed" } }, <TextAreaField id="n" name="notes" label="Notes" error="Explicit" />),
    );
    expect(html).toContain(">Explicit</p>");
    expect(html).not.toContain("Replayed");
  });

  it("keeps what was typed after an ActionForm rejects the save", async () => {
    const action = vi.fn(
      (): Promise<ActionResult> => Promise.resolve({ ok: false, error: "app.save_failed", fieldErrors: { notes: "app.too_short" } }),
    );
    const { container } = render(
      <ActionForm action={action} getErrorMessage={(code) => code} submitLabel="Save">
        <TextAreaField id="n" name="notes" label="Notes" defaultValue="Old" />
      </ActionForm>,
    );
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Line one\nLine two" } });
    const form = container.querySelector("form");
    if (form === null) throw new Error("ActionForm rendered no form");
    await act(async () => {
      fireEvent.submit(form);
      await Promise.resolve();
    });
    expect(action).toHaveBeenCalledOnce();
    const notes = screen.getByLabelText<HTMLTextAreaElement>("Notes");
    expect(notes.value).toBe("Line one\nLine two");
    expect(notes.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("app.too_short").id).toBe(notes.getAttribute("aria-describedby"));
  });
});

describe("TextAreaField growth", () => {
  it("sizes itself to its content when it mounts", () => {
    stubScrollHeight((element) => (element.value.split("\n").length > 3 ? 120 : 72));
    render(<TextAreaField id="n" name="notes" label="Notes" defaultValue={"1\n2\n3\n4\n5"} />);
    expect(screen.getByLabelText<HTMLTextAreaElement>("Notes").style.height).toBe("120px");
  });

  it("grows and shrinks as the text changes", () => {
    stubScrollHeight((element) => 24 * Math.max(3, element.value.split("\n").length));
    render(<TextAreaField id="n" name="notes" label="Notes" />);
    const notes = screen.getByLabelText<HTMLTextAreaElement>("Notes");
    expect(notes.style.height).toBe("72px");
    fireEvent.input(notes, { target: { value: "1\n2\n3\n4\n5" } });
    expect(notes.style.height).toBe("120px");
    fireEvent.input(notes, { target: { value: "1" } });
    expect(notes.style.height).toBe("72px");
  });

  it("follows a controlled value set by its owner", () => {
    stubScrollHeight((element) => 24 * Math.max(3, element.value.split("\n").length));
    function Owner() {
      const [notes, setNotes] = useState("");
      return (
        <>
          <TextAreaField id="n" name="notes" label="Notes" value={notes} onValueChange={setNotes} />
          <button type="button" onClick={() => setNotes("1\n2\n3\n4")}>
            Fill
          </button>
        </>
      );
    }
    render(<Owner />);
    const notes = screen.getByLabelText<HTMLTextAreaElement>("Notes");
    fireEvent.change(notes, { target: { value: "typed" } });
    expect(notes.value).toBe("typed");
    fireEvent.click(screen.getByText("Fill"));
    expect(notes.value).toBe("1\n2\n3\n4");
    expect(notes.style.height).toBe("96px");
  });
});
