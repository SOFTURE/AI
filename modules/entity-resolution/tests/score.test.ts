// The rule score: names, addresses, distance and soft keys, weights scaled to what both sides have.
import { getBigramSimilarity, getDistanceMeters, getNameSimilarity, scoreProfiles, type MatchProfile } from "@softure-ai/entity-resolution";
import { describe, expect, it } from "vitest";

const EMPTY: MatchProfile = { names: [], addresses: [], points: [], softKeys: [] };

describe("similarities", () => {
  it("scores equal strings 1, disjoint 0", () => {
    expect(getBigramSimilarity("salon", "salon")).toBe(1);
    expect(getBigramSimilarity("abc", "xyz")).toBe(0);
    expect(getBigramSimilarity("", "")).toBe(0);
  });

  it("ignores legal forms and word order in names", () => {
    expect(getNameSimilarity("Salon Ania Sp. z o.o.", "ania SALON")).toBe(1);
    expect(getNameSimilarity("Salon Ania", "Salon Anny")).toBeGreaterThan(0.6);
    expect(getNameSimilarity("Salon Ania", "Pizzeria Roma")).toBeLessThan(0.3);
  });

  it("measures distances in metres", () => {
    // About 111 m per 0.001 degree of latitude.
    expect(getDistanceMeters({ lat: 51.759, lng: 19.457 }, { lat: 51.76, lng: 19.457 })).toBeCloseTo(111.2, 0);
    expect(getDistanceMeters({ lat: 52.2297, lng: 21.0122 }, { lat: 50.0647, lng: 19.945 })).toBeCloseTo(252_000, -4);
  });
});

describe("scoreProfiles", () => {
  it("is 1 for the same name, address and place", () => {
    const side: MatchProfile = { names: ["Salon Ania"], addresses: ["piotrkowska 12 lodz"], points: [{ lat: 51.76, lng: 19.457 }], softKeys: [] };
    expect(scoreProfiles(side, side)).toMatchObject({ score: 1, name: 1, address: 1, geo: 1, softKeys: null, distanceMeters: 0 });
  });

  it("leaves out parts one side lacks and scales the rest", () => {
    const left: MatchProfile = { ...EMPTY, names: ["Salon Ania"], points: [{ lat: 51.76, lng: 19.457 }] };
    const right: MatchProfile = { ...EMPTY, names: ["Salon Ania"] };
    expect(scoreProfiles(left, right)).toMatchObject({ score: 1, geo: null, address: null });
  });

  it("scores places linearly between close and far", () => {
    const left: MatchProfile = { ...EMPTY, points: [{ lat: 51.76, lng: 19.457 }] };
    const near: MatchProfile = { ...EMPTY, points: [{ lat: 51.76 + 0.00475, lng: 19.457 }] };
    const far: MatchProfile = { ...EMPTY, points: [{ lat: 51.8, lng: 19.457 }] };
    expect(scoreProfiles(left, near).geo).toBeCloseTo((1000 - 528.2) / 950, 2);
    expect(scoreProfiles(left, far).score).toBe(0);
  });

  it("counts a shared soft key", () => {
    const left: MatchProfile = { ...EMPTY, names: ["Salon Ania"], softKeys: ["social:instagram:salon.ania"] };
    const right: MatchProfile = { ...EMPTY, names: ["Pizzeria Roma"], softKeys: ["social:instagram:salon.ania"] };
    const match = scoreProfiles(left, right);
    expect(match.softKeys).toBe(1);
    expect(match.score).toBeCloseTo(((match.name ?? 0) * 0.5 + 0.1) / 0.6, 3);
  });

  it("is 0 when nothing can be compared", () => {
    expect(scoreProfiles(EMPTY, EMPTY).score).toBe(0);
  });
});
