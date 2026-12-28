import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { toast } from "sonner";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import * as theme from "../src/index.js";

const UI_FILES = readdirSync(new URL("../src/ui/", import.meta.url))
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => name.replace(/\.tsx$/, ""));

const ENTRY_PATH = fileURLToPath(new URL("../src/index.ts", import.meta.url));

/** The `export * from` lines of the entry: a Server Component importing the root would load each such client module. */
function findStarReExports(source: string): string[] {
  const file = ts.createSourceFile(ENTRY_PATH, source, ts.ScriptTarget.Latest, true);
  return file.statements
    .filter((statement) => ts.isExportDeclaration(statement) && statement.exportClause === undefined)
    .map((statement) => statement.getText(file));
}

/**
 * The exports (values and types) of each `./ui/*` module the entry re-exports from that the entry itself does not
 * export. The compositions and helpers may keep internal exports; a shadcn file's exports are all public.
 */
function findNamesMissingFromEntry(): string[] {
  const program = ts.createProgram([ENTRY_PATH], {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
  });
  const checker = program.getTypeChecker();
  const entry = program.getSourceFile(ENTRY_PATH);
  const entrySymbol = entry === undefined ? undefined : checker.getSymbolAtLocation(entry);
  if (entry === undefined || entrySymbol === undefined) throw new Error(`Cannot read the entry module ${ENTRY_PATH}`);
  const exported = new Set(checker.getExportsOfModule(entrySymbol).map((symbol) => symbol.name));
  const missing: string[] = [];
  for (const statement of entry.statements) {
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier === undefined) continue;
    const specifier = statement.moduleSpecifier.getText(entry).slice(1, -1);
    if (!specifier.startsWith("./ui/")) continue;
    const moduleSymbol = checker.getSymbolAtLocation(statement.moduleSpecifier);
    if (moduleSymbol === undefined) throw new Error(`Cannot resolve ${specifier} from the entry`);
    for (const symbol of checker.getExportsOfModule(moduleSymbol)) {
      if (!exported.has(symbol.name)) missing.push(`${specifier}: ${symbol.name}`);
    }
  }
  return missing;
}

describe("@softure-ai/theme-notion", () => {
  it("names every re-export of the entry, so a Server Component importing it loads only the client modules it uses", () => {
    expect(findStarReExports(readFileSync(ENTRY_PATH, "utf8"))).toEqual([]);
  });

  it("re-exports every export of each shadcn module the entry names, types included", () => {
    expect(findNamesMissingFromEntry()).toEqual([]);
  }, 60_000);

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

  it("exports sonner's toast, so an app's toasts reach the theme's Toaster", () => {
    expect(theme.toast).toBe(toast);
  });
});
