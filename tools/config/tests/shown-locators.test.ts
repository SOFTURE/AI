import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSoftureEslintConfig, type SoftureEslintOptions } from "../src/eslint/index.js";

// The repository's node_modules, linked into the temp app so `@playwright/test` resolves with its real types.
const REPOSITORY_MODULES = fileURLToPath(new URL("../../../node_modules", import.meta.url));
const RULE_ID = "softure/shown-locators";
const FIXTURES = { module: "./fixtures" };
const HEADER = `import type { Frame, Locator, Page } from "@playwright/test";
declare function shown(locator: Locator): Locator;
declare const page: Page;
declare const frame: Frame;
declare const scope: Locator;
export const values: unknown[] = [];
`;

describe("the shown-locators rule", () => {
  let appDir = "";

  beforeAll(() => {
    appDir = mkdtempSync(join(tmpdir(), "softure-shown-"));
    symlinkSync(REPOSITORY_MODULES, join(appDir, "node_modules"), "dir");
    writeFileSync(
      join(appDir, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: "ESNext", moduleResolution: "Bundler" }, include: ["**/*.ts"] }),
    );
  });

  afterAll(() => rmSync(appDir, { recursive: true, force: true }));

  /** The lines the rule reports for `body` (after a header that declares `page`, `frame`, `scope` and `shown`). */
  async function lintLines(
    path: string,
    body: string,
    options: Omit<SoftureEslintOptions, "tsconfigRootDir"> = { fixtures: FIXTURES },
  ): Promise<number[]> {
    const filePath = join(appDir, path);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, `${HEADER}${body}\n`);
    const eslint = new ESLint({
      cwd: appDir,
      overrideConfigFile: true,
      overrideConfig: createSoftureEslintConfig({ tsconfigRootDir: appDir, ...options }),
    });
    const [result] = await eslint.lintFiles([filePath]);
    const fatal = result?.messages.find((message) => message.fatal);
    if (fatal) throw new Error(`lint of ${path} failed: ${fatal.message}`);
    const headerLines = HEADER.split("\n").length - 1;
    return (result?.messages ?? []).filter((message) => message.ruleId === RULE_ID).map((message) => message.line - headerLines);
  }

  it("reports each page-level text and CSS locator that shown() does not wrap", async () => {
    const body = [
      'values.push(page.locator("[data-x]"));',
      'values.push(page.getByText("Hello"));',
      'values.push(page.getByLabel("Name"));',
      'values.push(page.getByPlaceholder("Find"));',
      'values.push(page.getByTestId("row"));',
      'values.push(page.getByAltText("Logo"));',
      'values.push(page.getByTitle("Close"));',
    ].join("\n");
    expect(await lintLines("e2e/all.test.ts", body)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("knows a page by its type, whatever the variable is called, and covers frames", async () => {
    const body = [
      'export function find(current: Page): Locator { return current.locator("a"); }',
      'values.push(frame.getByText("Hello"));',
      'values.push(page.mainFrame().locator("a"));',
      'export function inside(target: Page | Locator): Locator { return target.locator("a"); }',
    ].join("\n");
    expect(await lintLines("e2e/named.test.ts", body)).toEqual([1, 2, 3, 4]);
  });

  it("reports a locator chained off an unwrapped page-level one, and one passed as a second argument", async () => {
    const body = ['values.push(page.locator("ul").locator("li"));', 'values.push(shown(scope), page.getByText("x"));'].join("\n");
    expect(await lintLines("e2e/chained.test.ts", body)).toEqual([1, 2]);
  });

  it("accepts a page-level locator wrapped in shown()", async () => {
    const body = [
      'values.push(shown(page.locator("[data-x]")));',
      'values.push(shown(page.getByLabel("Name")).fill("Ada"));',
      'values.push(shown(page.locator("ul")).locator("li"));',
    ].join("\n");
    expect(await lintLines("e2e/shown.test.ts", body)).toEqual([]);
  });

  it("leaves getByRole, locators chained from a locator, has/hasNot option values and and() arguments alone", async () => {
    const body = [
      'values.push(page.getByRole("button", { name: "Save" }));',
      'values.push(scope.locator("li"), scope.getByText("Hello"));',
      'values.push(shown(page.locator("li")).filter({ has: page.locator("b"), hasNot: page.getByText("x") }));',
      'values.push(page.locator("li", { has: page.getByText("x") }));',
      'export function local(locator: Locator): Locator { return locator.and(locator.page().locator(":not([hidden] *)")); }',
    ].join("\n");
    expect(await lintLines("e2e/exempt.test.ts", body)).toEqual([4]);
  });

  it("runs in the fixtures' test files only, and only with a fixtures module", async () => {
    const body = 'values.push(page.locator("a"));';
    expect(await lintLines("integration/page.test.ts", body)).toEqual([1]);
    expect(await lintLines("lib/page.ts", body)).toEqual([]);
    expect(await lintLines("e2e/page.test.ts", body, {})).toEqual([]);
  });

  it("is turned off with shownLocators: false", async () => {
    const body = 'values.push(page.locator("a"));';
    expect(await lintLines("e2e/off.test.ts", body, { fixtures: { ...FIXTURES, shownLocators: false } })).toEqual([]);
  });
});
