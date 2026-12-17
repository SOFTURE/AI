// Key normalisation: the same business written two ways becomes the same key.
import { getNameTokens, normaliseAddress, normaliseDomain, normaliseEmail, normaliseKey, normaliseName, normalisePhone, normaliseSocialHandle, normaliseTaxId } from "@softure-ai/entity-resolution";
import { describe, expect, it } from "vitest";

describe("normaliseDomain", () => {
  it.each([
    ["example.pl", "example.pl"],
    ["www.example.pl", "example.pl"],
    ["WWW.Example.PL.", "example.pl"],
    ["https://www.example.pl/kontakt?x=1", "example.pl"],
    ["http://example.pl:8080/", "example.pl"],
    ["biuro@example.pl", "example.pl"],
    ["shop.example.co.uk", "shop.example.co.uk"],
    ["https://www2.example.com", "example.com"],
  ])("%s -> %s", (input, expected) => {
    expect(normaliseDomain(input)).toBe(expected);
  });

  it("refuses text that is not a host", () => {
    expect(normaliseDomain("")).toBeNull();
    expect(normaliseDomain("localhost")).toBeNull();
    expect(normaliseDomain("not a domain")).toBeNull();
  });
});

describe("normalisePhone", () => {
  it.each([
    ["601 234 567", "+48601234567"],
    ["601-234-567", "+48601234567"],
    ["+48 601 234 567", "+48601234567"],
    ["0048 601 234 567", "+48601234567"],
    ["48 601 234 567", "+48601234567"],
    ["(22) 123 45 67", "+48221234567"],
    ["tel:+48601234567", "+48601234567"],
    ["+48 22 123 45 67 wew. 12", "+48221234567"],
    ["+1 (415) 555-0100", "+14155550100"],
    ["+44 (0)20 7946 0958", "+442079460958"],
    ["+49 30 1234567 ext. 5", "+49301234567"],
  ])("%s -> %s", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
  });

  it("uses the default country for numbers without a country code, dropping a trunk 0", () => {
    expect(normalisePhone("020 7946 0958", { defaultCountry: "GB" })).toBe("+442079460958");
    expect(normalisePhone("(415) 555-0100", { defaultCountry: "US" })).toBe("+14155550100");
  });

  it("refuses too short, too long, lettered and unknown-country numbers", () => {
    expect(normalisePhone("12 34")).toBeNull();
    expect(normalisePhone("+48 601 234 567 890 123")).toBeNull();
    expect(normalisePhone("call me")).toBeNull();
    expect(normalisePhone("601 234 567", { defaultCountry: "ZZ" })).toBeNull();
  });
});

describe("normaliseEmail", () => {
  it("lowers the address and normalises its domain", () => {
    expect(normaliseEmail(" Biuro@WWW.Example.PL ")).toBe("biuro@example.pl");
    expect(normaliseEmail("mailto:anna@example.com")).toBe("anna@example.com");
    expect(normaliseEmail("no-at-sign.example.com")).toBeNull();
    expect(normaliseEmail("a@b")).toBeNull();
  });
});

describe("normaliseSocialHandle", () => {
  it.each([
    ["https://www.instagram.com/Salon.Ania/?hl=pl", "instagram:salon.ania"],
    ["instagram.com/salon.ania", "instagram:salon.ania"],
    ["instagram:@Salon.Ania", "instagram:salon.ania"],
    ["https://m.facebook.com/SalonAnia/", "facebook:salonania"],
    ["https://www.facebook.com/profile.php?id=100012345", "facebook:id:100012345"],
    ["https://www.tiktok.com/@salon.ania", "tiktok:salon.ania"],
    ["https://twitter.com/SalonAnia", "x:salonania"],
    ["https://www.linkedin.com/company/salon-ania/about/", "linkedin:company:salon-ania"],
  ])("%s -> %s", (input, expected) => {
    expect(normaliseSocialHandle(input)).toBe(expected);
  });

  it("refuses posts, searches and unknown platforms without a URL", () => {
    expect(normaliseSocialHandle("https://www.instagram.com/p/C1abc/")).toBeNull();
    expect(normaliseSocialHandle("https://www.facebook.com/")).toBeNull();
    expect(normaliseSocialHandle("myspace:ania")).toBeNull();
  });
});

describe("normaliseTaxId", () => {
  it("keeps letters and digits in upper case with a country prefix", () => {
    expect(normaliseTaxId("123-456-32-18")).toBe("PL1234563218");
    expect(normaliseTaxId("PL 123 456 32 18")).toBe("PL1234563218");
    expect(normaliseTaxId("de123456789")).toBe("DE123456789");
    expect(normaliseTaxId("123456789", { defaultCountry: "CZ" })).toBe("CZ123456789");
    expect(normaliseTaxId("12")).toBeNull();
  });
});

describe("normaliseKey", () => {
  it("dispatches by type and lowers an app's own type", () => {
    expect(normaliseKey({ type: "phone", value: "601234567" })).toEqual({ type: "phone", value: "+48601234567" });
    expect(normaliseKey({ type: "booking_id", value: "  Salon  ANIA " })).toEqual({ type: "booking_id", value: "salon ania" });
    expect(normaliseKey({ type: "Bad Type", value: "x" })).toBeNull();
    expect(normaliseKey({ type: "email", value: "nope" })).toBeNull();
  });
});

describe("names and addresses", () => {
  it("drops legal forms, accents and order from names", () => {
    expect(normaliseName("Salon Urody ANIA Sp. z o.o.")).toBe("ania salon urody");
    expect(normaliseName("ANIA salon urody")).toBe("ania salon urody");
    expect(getNameTokens("Salon Urody Ania Sp. z o.o.")).toEqual(["ania", "salon", "urody"]);
  });

  it("folds addresses and drops street prefixes", () => {
    expect(normaliseAddress("Piotrkowska 12 90-001 Lodz")).toBe("piotrkowska 12 90 001 lodz");
    expect(normaliseAddress("ul.")).toBeNull();
  });
});
