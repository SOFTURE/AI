import { describe, expect, it } from "vitest";
import { findScriptsWithoutNonce, readCspNonce } from "@softure-ai/security/testing";

const NONCE = "AAECAwQFBgcICQoLDA0ODw==";

describe("findScriptsWithoutNonce", () => {
  it("lists inline scripts without the nonce or with another one", () => {
    const html =
      `<html><head><script nonce="${NONCE}">a()</script><script>b()</script></head>` +
      `<body><SCRIPT nonce='other'>c()</SCRIPT><script nonce=${NONCE}>d()</script></body></html>`;
    expect(findScriptsWithoutNonce(html, NONCE)).toEqual([
      { tag: "<script>", index: html.indexOf("<script>b") },
      { tag: "<SCRIPT nonce='other'>", index: html.indexOf("<SCRIPT") },
    ]);
  });

  it("skips scripts with src and data blocks", () => {
    const html =
      '<script src="/_next/static/a.js" async></script><script type="application/ld+json">{}</script>' +
      '<script type="application/json" id="data">{}</script>';
    expect(findScriptsWithoutNonce(html, NONCE)).toEqual([]);
  });

  it("finds nothing in a page without scripts", () => {
    expect(findScriptsWithoutNonce("<p>no scripts</p>", NONCE)).toEqual([]);
  });
});

describe("readCspNonce", () => {
  it("reads the nonce from script-src, else default-src, else null", () => {
    expect(readCspNonce(`default-src 'self'; script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'`)).toBe(NONCE);
    expect(readCspNonce(`default-src 'self' 'nonce-${NONCE}'`)).toBe(NONCE);
    expect(readCspNonce("default-src 'self'")).toBeNull();
  });
});
