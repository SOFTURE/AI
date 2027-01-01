// The calendar-day helpers stay light in a client bundle: a component that imports only a pure helper
// (`toCalendarDay`, day arithmetic, `formatCalendarDay`, periods, local date-times, zoned time) from the package
// entry carries none of zod. Only the schemas (`calendarDaySchema`, `calendarPeriodSchema`, `localDateTimeSchema`)
// bring it, from modules of their own.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const CORE_DIR = fileURLToPath(new URL("..", import.meta.url));

interface ClientBundle {
  readonly code: string;
  /** The files that put code into the bundle (the metafile also lists files tree-shaking dropped whole). */
  readonly inputs: readonly string[];
}

async function bundleImports(names: readonly string[]): Promise<ClientBundle> {
  const result = await build({
    stdin: {
      contents: `import { ${names.join(", ")} } from "@softure-ai/core";\nconsole.log(${names.join(", ")});\n`,
      resolveDir: CORE_DIR,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["node:*"],
    conditions: ["@softure-ai/source"],
    metafile: true,
    logLevel: "silent",
  });
  const inputs = Object.values(result.metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs)
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([path]) => path),
  );
  return { code: result.outputFiles[0]?.text ?? "", inputs };
}

function findZodInputs(bundle: ClientBundle): readonly string[] {
  return bundle.inputs.filter((input) => input.includes("node_modules/zod/"));
}

describe("a client bundle of the calendar-day helpers (issue 2177)", () => {
  it.each([
    [["toCalendarDay"]],
    [["getCalendarDay", "isCalendarDay"]],
    [["addCalendarDays", "addCalendarMonths", "calendarDaysBetween", "wholeMonthsBetween"]],
    [["formatCalendarDay", "formatCalendarMonth"]],
    [["isDayInPeriod", "doPeriodsOverlap", "countPeriodDays"]],
    [["isLocalDateTime", "getLocalDay"]],
    [["getZonedInstant", "getWallClock", "getDayStartInstant", "getLocalDateTimeInstant", "isTimeZone"]],
  ])("carries no zod for %j", async (names) => {
    const bundle = await bundleImports(names);

    expect(bundle.inputs.some((input) => input.includes("foundation/core/src/"))).toBe(true);
    expect(findZodInputs(bundle)).toEqual([]);
    expect(bundle.code).not.toContain("ZodString");
  });

  it.each([[["calendarDaySchema"]], [["calendarPeriodSchema"]], [["localDateTimeSchema"]]])(
    "still carries zod for the schema %j",
    async (names) => {
      const bundle = await bundleImports(names);

      expect(findZodInputs(bundle).length).toBeGreaterThan(0);
    },
  );
});
