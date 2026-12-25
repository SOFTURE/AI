import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCss } from "../scripts/build-css.mjs";
import * as theme from "../src/index.js";
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
  ConfirmActionButton,
  getButtonClass,
  IconButton,
  type IconButtonSize,
  type IconButtonTone,
  TrashIcon,
} from "../src/index.js";
import { COMPONENT_RULES } from "../src/ui/component-classes.js";

// Issue #2044: a component's look was its whole utility list on every instance (880 characters an icon button).

const outDir = mkdtempSync(join(tmpdir(), "softure-ui-components-"));
let styles = "";

beforeAll(() => {
  buildCss({ outDir, theme });
  styles = readFileSync(join(outDir, "styles.css"), "utf8");
});
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

const VARIANTS: readonly ButtonVariant[] = ["primary", "secondary", "ghost", "danger", "ink", "ink-outline"];
const SIZES: readonly ButtonSize[] = ["sm", "md", "lg"];
const ICON_SIZES: readonly IconButtonSize[] = ["sm", "md", "lg"];
const TONES: readonly IconButtonTone[] = ["neutral", "danger"];

/** The class attributes of rendered markup. */
function getClassAttributes(html: string): string[] {
  return [...html.matchAll(/class="([^"]*)"/g)].map(([, list]) => list ?? "");
}

/** The first class attribute of rendered markup (the component's root). */
function getRootClass(html: string): string {
  return getClassAttributes(html)[0] ?? "";
}

describe("component classes (#2044)", () => {
  it("renders the default Button with a class attribute under 100 characters", () => {
    const root = getRootClass(renderToStaticMarkup(<Button variant="primary">Save</Button>));
    expect(root).toBe("sft-button sft-button-md sft-button-primary");
    expect(root.length).toBeLessThan(100);
  });

  it("renders the default IconButton, bordered or not, with a class attribute under 100 characters", () => {
    const plain = getRootClass(renderToStaticMarkup(<IconButton label="Edit">x</IconButton>));
    const bordered = getRootClass(renderToStaticMarkup(<IconButton label="Edit" bordered>x</IconButton>));
    expect(plain).toBe("sft-icon-button sft-icon-button-sm sft-icon-button-neutral");
    expect(bordered).toBe("sft-icon-button sft-icon-button-sm sft-icon-button-neutral sft-icon-button-bordered");
    expect(bordered.length).toBeLessThan(100);
  });

  it("renders the ConfirmActionButton triggers with a class attribute under 100 characters", () => {
    const action = () => Promise.resolve({ ok: true as const });
    const iconOnly = renderToStaticMarkup(
      <ConfirmActionButton label="Delete" icon={<TrashIcon />} isIconOnly title="Delete?" description="Gone." confirmLabel="Delete" action={action} />,
    );
    const text = renderToStaticMarkup(<ConfirmActionButton label="Delete" title="Delete?" description="Gone." confirmLabel="Delete" action={action} />);
    expect(getRootClass(iconOnly)).toBe("sft-icon-button sft-icon-button-sm sft-icon-button-danger");
    expect(getRootClass(text)).toBe("sft-button sft-button-md sft-button-danger");
  });

  it("keeps the app's classes after the component's and renders none of its own when unstyled", () => {
    expect(getRootClass(renderToStaticMarkup(<Button variant="ghost" className="app-a" classNames={{ root: "app-b" }}>x</Button>))).toBe(
      "sft-button sft-button-md sft-button-ghost app-b app-a",
    );
    expect(renderToStaticMarkup(<IconButton label="Edit" unstyled>x</IconButton>)).not.toContain("class=");
  });

  it("adds the width and wrap utilities only when asked", () => {
    expect(getButtonClass({ variant: "primary", fullWidth: true, wrap: true })).toBe(
      "sft-button sft-button-md sft-button-primary sft:w-full sft:max-w-full sft:whitespace-normal sft:text-center",
    );
  });

  it("compiles a rule for every component class a button can render", () => {
    const rendered = new Set<string>();
    for (const variant of VARIANTS) {
      for (const size of SIZES) getButtonClass({ variant, size }).split(" ").forEach((name) => rendered.add(name));
    }
    for (const size of ICON_SIZES) {
      for (const tone of TONES) {
        const html = renderToStaticMarkup(<IconButton label="x" size={size} tone={tone} bordered>x</IconButton>);
        getRootClass(html).split(" ").forEach((name) => rendered.add(name));
      }
    }
    const componentClasses = [...rendered].filter((name) => name.startsWith("sft-"));
    expect(componentClasses.sort()).toEqual(COMPONENT_RULES.map(([name]) => name).sort());
    for (const name of componentClasses) expect(styles, name).toContain(`:where(.${name})`);
  });

  it("compiles each component rule from its utilities, without raising its specificity above a utility", () => {
    const rule = styles.match(/:where\(\.sft-icon-button\)\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("margin:0");
    expect(rule).toContain("display:inline-flex");
    expect(styles).toContain(":where(.sft-icon-button)[aria-pressed=true]{");
    expect(styles).toContain(":where(.sft-icon-button)[aria-pressed=true]:not(:disabled):hover{");
    // Plain `.sft-icon-button{` would outrank a slot utility such as Modal's `sft:-mr-1.5` when emitted after it.
    expect(styles).not.toMatch(/(?:^|[},;{])\.sft-(?:icon-)?button[\w-]*\s*\{/);
  });
});
