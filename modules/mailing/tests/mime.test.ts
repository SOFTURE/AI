// The MIME form `smtp()` and `gmail()` send: structure, encodings, line lengths and the derived Message-ID.
import { buildMimeMessage, encodeQuotedPrintable, encodeText, getEntityRefId, type ProviderMessage } from "@softure-ai/mailing";
import { describe, expect, it } from "vitest";

const NOW = new Date("2026-12-16T12:00:00Z");

const MESSAGE: ProviderMessage = {
  from: "Example <hello@mail.example.com>",
  to: "ada@example.org",
  replyTo: null,
  subject: "Your weekly summary",
  text: "Hello Ada",
  html: null,
  headers: {},
  idempotencyKey: null,
};

function build(overrides: Partial<ProviderMessage> = {}) {
  return buildMimeMessage({ ...MESSAGE, ...overrides }, { now: NOW });
}

/** The header block of a raw message, unfolded, by lower-cased name. */
function readHeaders(raw: string): Map<string, string> {
  const block = raw.slice(0, raw.indexOf("\r\n\r\n")).replace(/\r\n[ \t]/g, " ");
  return new Map(block.split("\r\n").map((line) => [line.slice(0, line.indexOf(":")).toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]));
}

function decodeWords(value: string): string {
  return value.replace(/\?=\s+=\?/g, "?==?").replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, base64: string) => Buffer.from(base64, "base64").toString("utf8"));
}

describe("buildMimeMessage", () => {
  it("writes a text-only mail as one quoted-printable part with the envelope headers", () => {
    const { raw, messageId, envelopeFrom } = build();
    const headers = readHeaders(raw);
    expect(envelopeFrom).toBe("hello@mail.example.com");
    expect(headers.get("from")).toBe("Example <hello@mail.example.com>");
    expect(headers.get("to")).toBe("ada@example.org");
    expect(headers.get("subject")).toBe("Your weekly summary");
    expect(headers.get("date")).toBe("Wed, 16 Dec 2026 12:00:00 +0000");
    expect(headers.get("message-id")).toBe(`<${messageId}>`);
    expect(headers.get("mime-version")).toBe("1.0");
    expect(headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(headers.get("content-transfer-encoding")).toBe("quoted-printable");
    expect(headers.has("reply-to")).toBe(false);
    expect(raw.endsWith("\r\n\r\nHello Ada\r\n")).toBe(true);
    expect(messageId).toMatch(/^[0-9a-f]{32}@mail\.example\.com$/);
  });

  it("ends every line in CRLF and keeps lines short", () => {
    const { raw } = build({ text: `${"long ".repeat(100)}\nGrüße ${"x".repeat(300)}`, html: "<p>Hi</p>", subject: "Grüße aus Köln, naïve café ".repeat(20).trim() });
    expect(raw.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of raw.split("\r\n")) expect(line.length).toBeLessThanOrEqual(78);
  });

  it("writes text and html as multipart/alternative, text first", () => {
    const { raw } = build({ html: "<p>Hello Ada</p>" });
    const type = readHeaders(raw).get("content-type") ?? "";
    expect(type).toMatch(/^multipart\/alternative; boundary="=_softure_[0-9a-f]{24}"$/);
    const boundary = /boundary="([^"]+)"/.exec(type)?.[1] ?? "";
    const parts = raw.split(`--${boundary}`);
    expect(parts).toHaveLength(4);
    expect(parts[1]).toContain("Content-Type: text/plain; charset=utf-8");
    expect(parts[2]).toContain("Content-Type: text/html; charset=utf-8");
    expect(parts[2]).toContain("<p>Hello Ada</p>");
    expect(parts[3]).toBe("--\r\n");
  });

  it("wraps the content and the attachments in multipart/mixed with base64 parts", () => {
    const content = new Uint8Array(200).map((_, index) => index);
    const { raw } = build({
      html: "<p>Hi</p>",
      attachments: [
        { filename: "invoice.pdf", contentType: "application/pdf", content },
        { filename: "Rechnung Grüße.pdf", contentType: "application/pdf", content: new Uint8Array([1, 2, 3]) },
      ],
    });
    expect(readHeaders(raw).get("content-type")).toMatch(/^multipart\/mixed; boundary="=_softure_/);
    expect(raw).toContain("multipart/alternative");
    expect(raw).toContain('Content-Type: application/pdf; name="invoice.pdf"');
    expect(raw).toContain('Content-Disposition: attachment; filename="invoice.pdf"');
    expect(raw).toContain("filename*=UTF-8''Rechnung%20Gr%C3%BC%C3%9Fe.pdf");
    const encoded = Buffer.from(content).toString("base64");
    expect(raw).toContain(encoded.slice(0, 76));
    expect(raw).toContain(`\r\n${encoded.slice(76, 152)}\r\n`);
  });

  it("encodes a non-ASCII subject and display name as encoded words and quotes a name with specials", () => {
    const { raw } = build({ subject: "Grüße aus Köln, naïve café", from: "Søren <hello@mail.example.com>", replyTo: "Plan Inc. <support@example.com>" });
    const headers = readHeaders(raw);
    expect(headers.get("subject")).toMatch(/^=\?UTF-8\?B\?/);
    expect(decodeWords(headers.get("subject") ?? "")).toBe("Grüße aus Köln, naïve café");
    expect(decodeWords(headers.get("from") ?? "")).toBe("Søren <hello@mail.example.com>");
    expect(headers.get("reply-to")).toBe('"Plan Inc." <support@example.com>');
  });

  it("derives the Message-ID from the idempotency key: the same key, the same id", () => {
    const first = build({ idempotencyKey: "campaign-1:ada" });
    const second = build({ idempotencyKey: "campaign-1:ada" });
    const other = build({ idempotencyKey: "campaign-1:bob" });
    expect(first.messageId).toBe(second.messageId);
    expect(other.messageId).not.toBe(first.messageId);
    expect(build().messageId).not.toBe(build().messageId);
  });

  it("names a mail with a key by X-Entity-Ref-ID, the Message-ID's local part, and not one without", () => {
    const { raw, messageId, entityRefId } = build({ idempotencyKey: "campaign-1:ada" });
    expect(entityRefId).toBe(getEntityRefId("campaign-1:ada"));
    expect(entityRefId).toMatch(/^[0-9a-f]{32}$/);
    expect(messageId.startsWith(`${entityRefId ?? ""}@`)).toBe(true);
    expect(readHeaders(raw).get("x-entity-ref-id")).toBe(entityRefId);
    const keyless = build();
    expect(keyless.entityRefId).toBeNull();
    expect(readHeaders(keyless.raw).has("x-entity-ref-id")).toBe(false);
    const own = build({ idempotencyKey: "k", headers: { "X-Entity-Ref-ID": "own-ref" } });
    expect(own.entityRefId).toBe("own-ref");
    expect(own.raw.match(/^X-Entity-Ref-ID:/gim)).toHaveLength(1);
  });

  it("passes extra headers through and lets them replace Message-ID and Date", () => {
    const { raw, messageId } = build({
      headers: { "List-Unsubscribe": "<https://example.com/u?r=1>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click", "Message-ID": "<own@example.com>", Date: "Tue, 15 Dec 2026 10:00:00 +0000" },
    });
    const headers = readHeaders(raw);
    expect(headers.get("list-unsubscribe")).toBe("<https://example.com/u?r=1>");
    expect(headers.get("list-unsubscribe-post")).toBe("List-Unsubscribe=One-Click");
    expect(messageId).toBe("own@example.com");
    expect(headers.get("message-id")).toBe("<own@example.com>");
    expect(headers.get("date")).toBe("Tue, 15 Dec 2026 10:00:00 +0000");
    expect(raw.match(/^Message-ID:/gim)).toHaveLength(1);
  });
});

describe("encodeQuotedPrintable", () => {
  it("keeps printable ASCII, encodes '=', UTF-8 and a space at the end of a line", () => {
    expect(encodeQuotedPrintable("a=b ü \nnext")).toEqual(["a=3Db =C3=BC=20", "next"]);
  });

  it("breaks long lines with soft breaks of at most 76 characters", () => {
    const lines = encodeQuotedPrintable("é".repeat(60));
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(76);
    expect(lines.slice(0, -1).every((line) => line.endsWith("="))).toBe(true);
    expect(lines.join("\n").replace(/=\n/g, "")).toBe("=C3=A9".repeat(60));
  });

  it("is empty-line safe", () => {
    expect(encodeQuotedPrintable("")).toEqual([""]);
    expect(encodeQuotedPrintable("a\r\n\r\nb")).toEqual(["a", "", "b"]);
  });
});

describe("encodeText", () => {
  it("leaves short printable ASCII as it is", () => {
    expect(encodeText("Hello there")).toBe("Hello there");
  });

  it("never splits a character across encoded words", () => {
    const encoded = encodeText("ü".repeat(100));
    for (const word of encoded.split(" ")) {
      expect(word.length).toBeLessThanOrEqual(75);
      expect(Buffer.from(/\?B\?(.*)\?=/.exec(word)?.[1] ?? "", "base64").toString("utf8")).toMatch(/^ü+$/);
    }
  });
});
