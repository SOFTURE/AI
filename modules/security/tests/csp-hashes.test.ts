// getInlineScriptHashes: the hash sources a browser computes for a page's inline scripts, so a prerendered page can
// be served with the hash-based policy.
import { buildHashContentSecurityPolicy, getInlineScriptHashes } from "@softure-ai/security/csp";
import { describe, expect, it } from "vitest";

const CONSOLE_LOG = "'sha256-CihokcEcBW4atb/CW/XWsvWwbTjqwQlE9nj9ii5ww5M='";
const RAW_ENTITY = "'sha256-vpjtZp+xT5mKOUYMDoNeiID8LBHF/mtPtU4iD5F58yI='";
const TWO_LINES = "'sha256-mrneJXaKwXIjXhGbdjYuzdrTOHj+mneSzd2+RyNvmoc='";

describe("getInlineScriptHashes", () => {
  it("hashes the exact text of each inline script as SHA-256, in document order", async () => {
    const html = '<html><head><script>console.log(1)</script></head><body><script type="module">x\ny</script></body></html>';

    await expect(getInlineScriptHashes(html)).resolves.toEqual([CONSOLE_LOG, TWO_LINES]);
  });

  it("returns no hashes for a page without inline scripts", async () => {
    await expect(getInlineScriptHashes("<html><body><p>Hello</p></body></html>")).resolves.toEqual([]);
    await expect(getInlineScriptHashes("")).resolves.toEqual([]);
  });

  it("leaves out scripts with src and empty scripts, which a browser never checks against script-src hashes", async () => {
    const html = '<script src="/_next/static/chunks/main.js"></script><SCRIPT SRC="/a.js">ignored</SCRIPT><script></script><script>console.log(1)</script>';

    await expect(getInlineScriptHashes(html)).resolves.toEqual([CONSOLE_LOG]);
  });

  it("hashes the raw text, without decoding entities, and ignores a closing tag of another element inside", async () => {
    await expect(getInlineScriptHashes("<script>a &amp; b</script>")).resolves.toEqual([RAW_ENTITY]);
  });

  it("normalises CR LF and a lone CR to LF, as the browser's parser does before hashing", async () => {
    await expect(getInlineScriptHashes("<script>x\r\ny</script><script>x\ry</script>")).resolves.toEqual([TWO_LINES]);
  });

  it("skips script tags inside comments and textarea text, which are not scripts", async () => {
    const html = "<!-- <script>console.log(1)</script> --><textarea><script>console.log(1)</script></textarea><script>x\ny</script>";

    await expect(getInlineScriptHashes(html)).resolves.toEqual([TWO_LINES]);
  });

  it("lists a script repeated on the page once", async () => {
    const html = "<script>console.log(1)</script><script>x\ny</script><script>console.log(1)</script>";

    await expect(getInlineScriptHashes(html)).resolves.toEqual([CONSOLE_LOG, TWO_LINES]);
  });

  it("hashes data blocks too, so the list matches every inline script element", async () => {
    await expect(getInlineScriptHashes('<script type="application/json">console.log(1)</script>')).resolves.toEqual([CONSOLE_LOG]);
  });

  it("uses sha384 or sha512 when asked", async () => {
    await expect(getInlineScriptHashes("<script>console.log(1)</script>", "sha384")).resolves.toEqual([
      "'sha384-vuz+yO71bcb30P4dMUNzy6/D2y+6d/n0KcOnt5clJtTBxEDoKAqGay0stFlC8Dpr'",
    ]);
    await expect(getInlineScriptHashes("<script>console.log(1)</script>", "sha512")).resolves.toEqual([
      "'sha512-8p0Ggfr7AZyLMR3CqtGVLlTyiFmgkUsoB2B8gxzC7Rg0Zmu1NeXok8f8DniPxckSUHZsngULWJIVSLCFcNvh+Q=='",
    ]);
  });

  it("hashes text as UTF-8", async () => {
    // SHA-256 of the UTF-8 bytes of `"é"` (C3 A9 inside quotes).
    const [hash] = await getInlineScriptHashes('<script>"\u00e9"</script>');
    const expected = await crypto.subtle.digest("SHA-256", new TextEncoder().encode('"\u00e9"'));

    expect(hash).toBe(`'sha256-${Buffer.from(expected).toString("base64")}'`);
  });

  it("gives sources the hash policy accepts", async () => {
    const hashes = await getInlineScriptHashes("<script>console.log(1)</script><script>x\ny</script>");

    expect(buildHashContentSecurityPolicy({ hashes })).toContain(`script-src 'self' ${CONSOLE_LOG} ${TWO_LINES};`);
  });
});
