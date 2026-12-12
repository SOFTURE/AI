import { describe, expect, it } from "vitest";
import { IMAGE_PINS } from "./image-pins.js";

const DIGEST = "@sha256:[0-9a-f]{64}$";

describe("IMAGE_PINS", () => {
  it("pins Node 22 alpine and trixie-slim to an exact version and a digest", () => {
    expect(IMAGE_PINS.node).toMatch(new RegExp(`^node:22\\.\\d+\\.\\d+-alpine${DIGEST}`));
    expect(IMAGE_PINS.nodeDebian).toMatch(new RegExp(`^node:22\\.\\d+\\.\\d+-trixie-slim${DIGEST}`));
  });

  it("pins Postgres 13 to 18 in both variants to an exact version of that major and a digest", () => {
    const majors = ["13", "14", "15", "16", "17", "18"];
    expect(Object.keys(IMAGE_PINS.postgres)).toEqual(majors);
    expect(Object.keys(IMAGE_PINS.postgresAlpine)).toEqual(majors);
    for (const major of majors) {
      expect(IMAGE_PINS.postgres[major]).toMatch(new RegExp(`^postgres:${major}\\.\\d+${DIGEST}`));
      expect(IMAGE_PINS.postgresAlpine[major]).toMatch(new RegExp(`^postgres:${major}\\.\\d+-alpine${DIGEST}`));
    }
  });

  it("pins Traefik 3.5 and cloudflared to an exact release and a digest (issue #1768)", () => {
    expect(IMAGE_PINS.traefik).toMatch(new RegExp(`^traefik:v3\\.5\\.\\d+${DIGEST}`));
    expect(IMAGE_PINS.cloudflared).toMatch(new RegExp(`^cloudflare/cloudflared:\\d{4}\\.\\d+\\.\\d+${DIGEST}`));
  });
});
