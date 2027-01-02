import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildThemeStylesheet, parseThemePackageConfig, type ThemePackageConfig } from "@softure-ai/theme-kit/build";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { NOTION_THEME, TONE_EDGE, TONE_FILL, TONE_TEXT } from "../src/index.js";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));
// The kit's page stylesheets, from its sources: an app imports them as `@softure-ai/theme-kit/<name>.css`.
const KIT_STYLESHEETS = ["base.css", "maplibre.css"].map((name) => fileURLToPath(new URL(`../../theme-kit/src/${name}`, import.meta.url)));
// The theme's own page base, from its sources: an app imports it as `@softure-ai/theme-notion/page.css`.
const PAGE_STYLESHEET = fileURLToPath(new URL("../src/page.css", import.meta.url));

function readConfig(): ThemePackageConfig {
  const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8")) as { softureTheme?: unknown };
  const parsed = parseThemePackageConfig(manifest.softureTheme);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.config;
}

const CONFIG = readConfig();

function getTailwindCli(): string {
  const manifestPath = createRequire(import.meta.url).resolve("@tailwindcss/cli/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin: { tailwindcss: string } };
  return join(dirname(manifestPath), manifest.bin.tailwindcss);
}

// Classes an app writes in its own markup.
const APP_CLASSES = ["min-h-touch-target", "size-touch-target", "size-3.5"];

let workDir = "";
let compiled = "";

// An app's globals.css: Tailwind, the theme and the kit's page stylesheets, compiled by the real Tailwind CLI over the component sources.
beforeAll(() => {
  // Inside the package, so `tw-animate-css` and `tailwindcss` resolve from its node_modules as in an app.
  workDir = mkdtempSync(join(PACKAGE_DIR, ".css-test-"));
  const sources = CONFIG.sources.map((source) => join(PACKAGE_DIR, "src", source));
  writeFileSync(join(workDir, "theme.css"), buildThemeStylesheet({ theme: NOTION_THEME, sources, imports: CONFIG.imports }));
  const kitImports = [...KIT_STYLESHEETS, PAGE_STYLESHEET].map((path) => `@import ${JSON.stringify(path)};
`).join("");
  // An app's own markup reaches Tailwind as its own source; here inline, for the sizes no component uses.
  const appSource = `@source inline("${APP_CLASSES.join(" ")}");
`;
  writeFileSync(join(workDir, "app.css"), `@import "tailwindcss" source(none);
@import "./theme.css";
${kitImports}${appSource}`);
  execFileSync(process.execPath, [getTailwindCli(), "-i", join(workDir, "app.css"), "-o", join(workDir, "out.css")], {
    cwd: workDir,
    stdio: ["ignore", "ignore", "pipe"],
  });
  compiled = readFileSync(join(workDir, "out.css"), "utf8");
});

/** One top-level rule of the utilities layer, by its selector, with its nested rules (a component class's rule). */
function readRule(selector: string): string {
  const start = compiled.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule ${selector}`);
  let depth = 0;
  for (let index = compiled.indexOf("{", start); index < compiled.length; index++) {
    if (compiled[index] === "{") depth++;
    if (compiled[index] === "}" && --depth === 0) return compiled.slice(start, index + 1);
  }
  throw new Error(`rule ${selector} does not end`);
}

afterAll(() => {
  if (workDir !== "") rmSync(workDir, { recursive: true, force: true });
});

describe("theme.css in an app's Tailwind", () => {
  it("names the components as sources and imports the animations the components use", () => {
    expect(buildThemeStylesheet({ theme: NOTION_THEME, ...CONFIG }).split("\n").slice(0, 3)).toEqual([
      '@import "tw-animate-css";',
      '@source "./ui";',
      '@source "./notion";',
    ]);
  });

  it("generates the utilities the components use, on the theme's tokens", () => {
    for (const utility of [".bg-field", ".shadow-menu", ".text-page-title", ".rounded-xl", ".bg-green-tag", ".min-h-row-height"]) {
      expect([utility, compiled.includes(utility)]).toEqual([utility, true]);
    }
    expect(compiled).toMatch(/\.shadow-menu \{[^}]*var\(--shadow-menu\)/);
    expect(compiled).toContain("--primary: #0171cf;");
  });

  it("writes the component classes once, on the theme's tokens, after the utilities (issue 2176)", () => {
    const button = readRule(":where(.notion-btn-default)");
    expect(button).toContain("background-color: var(--primary);");
    expect(button).toMatch(/&:hover \{\s*@media \(hover: hover\) \{\s*background-color: var\(--primary-hover\);/);
    expect(readRule(":where(.notion-badge-color-green)")).toContain("background-color: var(--green-tag);");
    expect(compiled.indexOf(":where(.notion-badge)")).toBeGreaterThan(compiled.indexOf(".bg-field {"));
  });

  it("lets a size utility on an icon inside a Badge or a Status win over the badge's own icon size (issue 2183)", () => {
    // The icon rules select `:where(.<class>)>svg`, one element's weight, so an icon's own `size-3.5` (one class) wins;
    // the badge's size applies to an icon that sets none.
    const badge = readRule(":where(.notion-badge)");
    expect(badge).toMatch(/&>svg \{\s*width: calc\(var\(--spacing\) \* 3\);\s*height: calc\(var\(--spacing\) \* 3\);/);
    expect(readRule(":where(.notion-status)")).toMatch(/&>svg \{\s*width: calc\(var\(--spacing\) \* 4\);/);
    expect(readRule(".size-3\\.5")).toMatch(/width: calc\(var\(--spacing\) \* 3\.5\);/);
  });

  it("generates inline code's text style and its own colour as two utilities", () => {
    expect(compiled).toMatch(/\.text-code \{\s*font-size: 13px;/);
    expect(compiled).toMatch(/\.text-code-foreground \{\s*color: var\(--code-foreground\);/);
  });

  it("gives an app's phone rows the 44 px touch-target size", () => {
    expect(compiled).toMatch(/\.min-h-touch-target \{\s*min-height: 44px;\s*\}/);
    expect(compiled).toMatch(/\.size-touch-target \{\s*width: 44px;\s*height: 44px;\s*\}/);
  });

  it("generates the TabBar's line-tab utilities, the current tab's underline included", () => {
    for (const utility of [".h-control-height", ".text-ui-medium", ".duration-120", ".after\\:h-0\\.5", ".tabular-nums"]) {
      expect([utility, compiled.includes(utility)]).toEqual([utility, true]);
    }
    expect(compiled).toMatch(/\.aria-\\\[current\\=page\\\]\\:after\\:opacity-100/);
  });

  it("generates the TabBar's status mark and sub-level utilities", () => {
    for (const utility of [".h-6", ".px-1\\.5", ".text-ui {", ".size-3\\.5\\!", ".sr-only", ".aria-\\[current\\=page\\]\\:bg-accent"]) {
      expect([utility, compiled.includes(utility)]).toEqual([utility, true]);
    }
  });

  it("lets the line variant and the focus border override the selected tab's boundary", () => {
    const boundary = compiled.indexOf(".data-\\[state\\=active\\]\\:border-input[");
    // Tailwind 4.3.4 wraps a group variant's selector in `:is(...)`, so match the class name wherever it sits.
    const lineOverride = compiled.search(/\.group-data-\\\[variant\\=line\\\]\\\/tabs-list\\:data-\\\[state\\=active\\\]\\:border-transparent[:)]/);
    const focus = compiled.indexOf(".focus-visible\\:data-\\[state\\=active\\]\\:border-ring:");
    expect(boundary).toBeGreaterThan(-1);
    expect(lineOverride).toBeGreaterThan(boundary);
    expect(focus).toBeGreaterThan(boundary);
  });

  it("generates every tone's class names without an app source of its own", () => {
    for (const className of new Set([...Object.values(TONE_TEXT), ...Object.values(TONE_FILL), ...Object.values(TONE_EDGE)])) {
      expect([className, compiled.includes(`.${className} {`)]).toEqual([className, true]);
    }
  });

  it("generates the sortable row's touch defaults and its lifted look", () => {
    for (const utility of [".touch-none", ".cursor-grab"]) {
      expect([utility, compiled.includes(utility)]).toEqual([utility, true]);
    }
    const row = readRule(":where(.notion-sortable-item)");
    for (const declaration of ["touch-action: manipulation;", "-webkit-touch-callout: none;", "background-color: var(--accent-strong);", "z-index: 10;"]) {
      expect([declaration, row.includes(declaration)]).toEqual([declaration, true]);
    }
    expect(row).toMatch(/&\[data-dragging\] \{/);
  });

  it("generates the side panel's layout variants and its hidden rule", () => {
    for (const utility of [".z-3", ".shadow-menu", "\\[\\&\\[hidden\\]\\]\\:hidden", "max-sm\\:data-\\[layout\\=beside\\]\\:absolute", "data-\\[layout\\=list\\]\\:flex-none"]) {
      expect([utility, compiled.includes(utility)]).toEqual([utility, true]);
    }
  });

  it("registers the side panel's width variable as non-inherited, so a resize restyles only the panel", () => {
    expect(compiled).toMatch(/@property --side-panel-width \{\s*syntax: "<length>";\s*inherits: false;\s*initial-value: 0px;\s*\}/);
  });

  it("generates the open and close animations from tw-animate-css", () => {
    expect(compiled).toContain(".animate-in");
  });

  it("leaves out Tailwind's default palette", () => {
    expect(compiled).not.toContain("--color-red-500");
  });

  it("compiles dark: to the theme's scheme rule, not to the system setting alone", () => {
    expect(compiled).toMatch(/\.dark\\:bg-transparent:where\(\.dark, \.dark \*, \[data-theme="dark"\], \[data-theme="dark"\] \*\)/);
  });
});

describe("the kit's page stylesheets after theme.css", () => {
  const sans = NOTION_THEME.fonts.sans;

  it("gives body the theme's background, text colour and sans font, without the browser's margin", () => {
    expect(compiled).toContain(`body {\n    margin: 0;\n    background: var(--background);\n    color: var(--foreground);\n    font-family: ${sans};\n  }`);
  });

  it("draws a border without a colour class in the theme's border colour, after Tailwind's preflight", () => {
    const preflight = compiled.indexOf("border: 0 solid;");
    const fallback = compiled.indexOf("*, ::before, ::after, ::backdrop {\n    border-color: var(--border);\n    outline-color: var(--ring);");
    expect(preflight).toBeGreaterThan(-1);
    expect(fallback).toBeGreaterThan(preflight);
    expect(compiled.slice(fallback)).toMatch(/^[^}]*outline-color: color-mix\(in oklab, var\(--ring\) 50%, transparent\);/);
  });

  it("gives MapLibre maps the theme's sans font", () => {
    expect(compiled).toContain(`body .maplibregl-map {\n  font-family: ${sans};\n}`);
  });
});

describe("page.css after theme.css", () => {
  it("sets the text outside the components to Tailwind's text-sm (14 px)", () => {
    expect(compiled).toContain("--text-sm: 0.875rem;");
    expect(compiled).toContain("body {\n    font-size: var(--text-sm);\n    line-height: var(--text-sm--line-height);\n  }");
  });

  it("colours selected text with the blue tag colour and smooths the page's fonts", () => {
    expect(compiled).toContain("::selection {\n    background: var(--blue-tag);\n  }");
    expect(compiled).toContain("html {\n    -webkit-font-smoothing: antialiased;\n  }");
  });
});
