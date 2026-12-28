import { readdirSync, readFileSync } from "node:fs";

import { toast } from "sonner";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import * as theme from "../src/index.js";

const UI_FILES = readdirSync(new URL("../src/ui/", import.meta.url))
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => name.replace(/\.tsx$/, ""));

const ENTRY_SOURCE = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
const ENTRY = ts.createSourceFile("index.ts", ENTRY_SOURCE, ts.ScriptTarget.Latest, true);

describe("@softure-ai/theme-notion", () => {
  // A Server Component that imports the entry makes the bundler follow each re-export. It cannot read the names of a
  // star re-export of a "use client" module, so it sent every such module to the browser with every page (#2123).
  it("re-exports every module by name, never with a star", () => {
    const stars = ENTRY.statements.filter((statement) => ts.isExportDeclaration(statement) && (statement.exportClause === undefined || !ts.isNamedExports(statement.exportClause)));
    expect(stars.map((statement) => statement.getText(ENTRY))).toEqual([]);
  });

  it("exports no undefined value", () => {
    expect(Object.entries(theme).filter(([, value]) => value === undefined)).toEqual([]);
  });

  it("exports every shadcn component file, by its main component", async () => {
    expect(UI_FILES.length).toBe(37);
    for (const file of UI_FILES) {
      const module = (await import(`../src/ui/${file}.tsx`)) as Record<string, unknown>;
      const names = Object.keys(module);
      expect([file, names.length > 0]).toEqual([file, true]);
      for (const name of names) expect([file, name, name in theme]).toEqual([file, name, true]);
    }
  });

  it("exports every name of the plain helper files beside the components", async () => {
    const helperFiles = readdirSync(new URL("../src/ui/", import.meta.url)).filter((name) => name.endsWith(".ts"));
    expect(helperFiles.sort()).toEqual(["sidebar-state.ts", "switch-thumb.ts", "tabs-variants.ts"]);
    for (const file of helperFiles) {
      const names = Object.keys((await import(`../src/ui/${file}`)) as Record<string, unknown>);
      expect([file, names.length > 0]).toEqual([file, true]);
      for (const name of names) expect([file, name, name in theme]).toEqual([file, name, true]);
    }
  });

  it("exports sonner's toast, so an app's toasts reach the theme's Toaster", () => {
    expect(theme.toast).toBe(toast);
  });
});
