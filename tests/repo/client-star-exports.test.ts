// No package source re-exports a `"use client"` module with a star. A Server Component that imports an entry makes the
// bundler follow each re-export; it cannot read the names of a star over a client module from the server side, so the
// whole module becomes a client reference of the page and loads in the browser, used or not (#2123: the theme's entry
// sent 26 unused components to every page). A re-export by name is narrowed to the names in use.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { listRepoFiles, REPO_ROOT } from "./repo-files.js";

const PACKAGE_SOURCE = /^(foundation|modules|themes|tools)\/[^/]+\/src\/.+\.tsx?$/;
const NOT_SOURCE = /\.(test|d)\.tsx?$/;

/** The source file a relative specifier of a package's source names (`./x.js` is `./x.ts` or `./x.tsx`). */
function resolveSource(fromFile: string, specifier: string): string | undefined {
  const base = posix.join(dirname(fromFile), specifier.replace(/\.js$/, ""));
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) => existsSync(join(REPO_ROOT, candidate)));
}

/** Every `export * from "<relative>"` of a source text, with its line. */
export function findStarExports(fileName: string, source: string): { specifier: string; line: number }[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  return file.statements.flatMap((statement) => {
    if (!ts.isExportDeclaration(statement) || statement.exportClause !== undefined || statement.moduleSpecifier === undefined) return [];
    if (!ts.isStringLiteral(statement.moduleSpecifier) || !statement.moduleSpecifier.text.startsWith(".")) return [];
    return [{ specifier: statement.moduleSpecifier.text, line: file.getLineAndCharacterOfPosition(statement.getStart(file)).line + 1 }];
  });
}

/** Whether a source text opens with the `"use client"` directive (comments before it do not count). */
export function isClientModule(source: string): boolean {
  const first = ts.createSourceFile("module.tsx", source, ts.ScriptTarget.Latest, false).statements[0];
  return first !== undefined && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client";
}

describe("star re-exports of the packages", () => {
  it("reads a star, its line, and a client directive after comments", () => {
    expect(findStarExports("index.ts", 'export { a } from "./a.js";\nexport * from "./b.js";\nexport * as c from "./c.js";\nexport * from "zod";\n')).toEqual([{ specifier: "./b.js", line: 2 }]);
    expect([isClientModule('"use client";\nexport const a = 1;'), isClientModule("// note\n/* more */\n'use client'\n"), isClientModule('export const a = "use client";')]).toEqual([true, true, false]);
  });

  it("never star re-export a \"use client\" module", () => {
    const files = listRepoFiles().filter((file) => PACKAGE_SOURCE.test(file) && !NOT_SOURCE.test(file));
    let starCount = 0;
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(join(REPO_ROOT, file), "utf8");
      if (!source.includes("export *")) continue;
      for (const { specifier, line } of findStarExports(file, source)) {
        starCount += 1;
        const target = resolveSource(file, specifier);
        if (target !== undefined && isClientModule(readFileSync(join(REPO_ROOT, target), "utf8"))) offenders.push(`${file}:${String(line)} export * from "${specifier}"`);
      }
    }

    expect(files.length).toBeGreaterThan(100);
    // The stars that stay re-export plain modules (helpers, server code); the count proves they were read.
    expect(starCount).toBeGreaterThan(10);
    expect(offenders).toEqual([]);
  });
});
