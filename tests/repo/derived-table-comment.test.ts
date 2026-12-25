// Issue #2053: @softure-ai/db writes the comment that marks a derived table, and @softure-ai/deploy (also through
// @softure-ai/backup) reads it; deploy does not import db at run time, so each package holds the string.
import { describe, expect, it } from "vitest";
import { DERIVED_TABLE_COMMENT as WRITTEN } from "@softure-ai/db";
import { DERIVED_TABLE_COMMENT as READ } from "@softure-ai/deploy";

describe("the derived-table comment", () => {
  it("is the same string in the package that writes it and the one that reads it", () => {
    expect(READ).toBe(WRITTEN);
    expect(WRITTEN).toBe("softure:derived");
  });
});
