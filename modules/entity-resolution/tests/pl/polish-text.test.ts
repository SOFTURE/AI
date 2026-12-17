// Names and addresses written in Polish, with Polish letters and legal forms.
import { normaliseAddress, normaliseName } from "@softure-ai/entity-resolution";
import { describe, expect, it } from "vitest";

describe("Polish names and addresses", () => {
  it("fold Polish letters and drop the legal form", () => {
    expect(normaliseName("Łódzka Klinika Włosów S.A.")).toBe("klinika lodzka wlosow");
    expect(normaliseName("Gabinet Trychologiczny Spółka Jawna")).toBe("gabinet jawna trychologiczny");
  });

  it("fold the city and drop the street prefix", () => {
    expect(normaliseAddress("ul. Piotrkowska 12, 90-001 Łódź")).toBe("piotrkowska 12 90 001 lodz");
  });
});
