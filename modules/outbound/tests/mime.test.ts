// RFC 5322 messages: header encoding, threading headers, plain and alternative bodies, base64url.
import { buildRawMessage, createMessageId, encodeHeaderText, formatMailbox, parseMailbox, toBase64Url } from "@softure-ai/outbound";
import { describe, expect, it } from "vitest";

const BASE = {
  from: { name: "Ann Smith", address: "ann@example.com" },
  to: "bob@example.org",
  subject: "Quick question",
  text: "Hello Bob,\nhow are you?",
  messageId: "<m1@example.com>",
  date: new Date("2026-12-16T09:15:00Z"),
};

function decodeBase64Body(raw: string, marker: string): string {
  const start = raw.indexOf(marker);
  const body = raw.slice(start + marker.length).split("\r\n\r\n")[1]?.split("\r\n--")[0] ?? "";
  return Buffer.from(body.replaceAll("\r\n", ""), "base64").toString("utf8");
}

describe("parseMailbox", () => {
  it("reads a named, quoted, bracketed and bare address", () => {
    expect(parseMailbox("Ann Smith <ann@example.com>")).toEqual({ name: "Ann Smith", address: "ann@example.com" });
    expect(parseMailbox('"Smith, Ann" <ann@example.com>')).toEqual({ name: "Smith, Ann", address: "ann@example.com" });
    expect(parseMailbox("<ann@example.com>")).toEqual({ name: null, address: "ann@example.com" });
    expect(parseMailbox("ann@example.com")).toEqual({ name: null, address: "ann@example.com" });
  });

  it("refuses text without an address", () => {
    expect(parseMailbox("Ann Smith")).toBeNull();
    expect(parseMailbox("")).toBeNull();
    expect(parseMailbox("Ann <not an address>")).toBeNull();
    expect(parseMailbox("a@b@c")).toBeNull();
  });

  it("reads hostile input in linear time", () => {
    const started = performance.now();
    expect(parseMailbox(`<${"!@".repeat(50_000)}`)).toBeNull();
    expect(parseMailbox(`${" ".repeat(50_000)}x`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("encodeHeaderText and formatMailbox", () => {
  it("keeps ASCII as is", () => {
    expect(encodeHeaderText("Quick question")).toBe("Quick question");
    expect(formatMailbox({ name: "Ann \"A\" Smith", address: "ann@example.com" })).toBe('"Ann \\"A\\" Smith" <ann@example.com>');
    expect(formatMailbox({ name: null, address: "ann@example.com" })).toBe("ann@example.com");
  });

  it("encodes UTF-8 as base64 words of at most 75 characters that decode back", () => {
    const subject = "Grüße aus Köln, déjà vu ".repeat(4).trim();
    const encoded = encodeHeaderText(subject);
    const words = encoded.split("\r\n ");
    expect(words.length).toBeGreaterThan(1);
    for (const word of words) {
      expect(word.length).toBeLessThanOrEqual(75);
      expect(word).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
    }
    const decoded = words.map((word) => Buffer.from(word.slice(10, -2), "base64").toString("utf8")).join("");
    expect(decoded).toBe(subject);
  });
});

describe("buildRawMessage", () => {
  it("writes the headers and a base64 UTF-8 plain body with CRLF line ends", () => {
    const raw = buildRawMessage(BASE);
    expect(raw).toContain('From: "Ann Smith" <ann@example.com>\r\n');
    expect(raw).toContain("To: bob@example.org\r\n");
    expect(raw).toContain("Subject: Quick question\r\n");
    expect(raw).toContain("Date: Wed, 16 Dec 2026 09:15:00 +0000\r\n");
    expect(raw).toContain("Message-ID: <m1@example.com>\r\nX-Entity-Ref-ID: <m1@example.com>\r\n");
    expect(raw).toContain("Content-Type: text/plain; charset=UTF-8\r\n");
    expect(raw).not.toContain("In-Reply-To");
    expect(raw).not.toMatch(/[^\r]\n/);
    expect(decodeBase64Body(raw, "Content-Transfer-Encoding: base64")).toBe("Hello Bob,\r\nhow are you?");
  });

  it("adds the threading headers of a follow-up", () => {
    const raw = buildRawMessage({ ...BASE, inReplyTo: "<m1@example.com>", references: ["<m0@example.com>", "<m1@example.com>"], messageId: "<m2@example.com>" });
    expect(raw).toContain("In-Reply-To: <m1@example.com>\r\n");
    expect(raw).toContain("References: <m0@example.com> <m1@example.com>\r\n");
  });

  it("puts an HTML body next to the text as multipart/alternative", () => {
    const raw = buildRawMessage({ ...BASE, html: "<p>Hello Bob</p>", boundary: "b1" });
    expect(raw).toContain('Content-Type: multipart/alternative; boundary="b1"\r\n');
    expect(raw.match(/--b1\r\n/g)).toHaveLength(2);
    expect(raw.trimEnd().endsWith("--b1--")).toBe(true);
    expect(decodeBase64Body(raw, "Content-Type: text/html; charset=UTF-8")).toBe("<p>Hello Bob</p>");
  });
});

describe("createMessageId and toBase64Url", () => {
  it("makes a unique id on the sender's domain", () => {
    const first = createMessageId("ann@example.com");
    expect(first).toMatch(/^<[0-9a-f-]{36}@example\.com>$/);
    expect(createMessageId("ann@example.com")).not.toBe(first);
  });

  it("encodes without padding or + and /", () => {
    const encoded = toBase64Url("subject?>>> ünïcode");
    expect(encoded).not.toMatch(/[+/=]/);
    expect(Buffer.from(encoded, "base64url").toString("utf8")).toBe("subject?>>> ünïcode");
  });
});
