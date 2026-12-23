// The hash sources of a page's inline scripts, computed the way a browser checks them against `script-src`: the
// digest of the script element's text as UTF-8. Web Crypto only, so it runs in the edge runtime and in Node.
import { Parser } from "htmlparser2";

/** The digest a hash source names. */
export type InlineScriptHashAlgorithm = "sha256" | "sha384" | "sha512";

const DIGEST_NAMES: Readonly<Record<InlineScriptHashAlgorithm, string>> = {
  sha256: "SHA-256",
  sha384: "SHA-384",
  sha512: "SHA-512",
};

/**
 * `'sha256-…'` sources for every inline `<script>` of `html` (no `src`, non-empty text), in document order, each once:
 * `buildHashContentSecurityPolicy({ hashes: await getInlineScriptHashes(html) })`. Pass the exact HTML the page is
 * served with: one changed byte in a script changes its hash. Script text is raw (entities are not decoded); line
 * breaks are normalised to LF first, as the browser's parser does. Scripts inside comments or `<textarea>` are text,
 * not scripts, and are left out.
 */
export async function getInlineScriptHashes(html: string, algorithm: InlineScriptHashAlgorithm = "sha256"): Promise<string[]> {
  const digestName = DIGEST_NAMES[algorithm];
  const hashes: string[] = [];
  for (const text of findInlineScriptTexts(html)) {
    const digest = await crypto.subtle.digest(digestName, new TextEncoder().encode(text));
    const source = `'${algorithm}-${toBase64(new Uint8Array(digest))}'`;
    if (!hashes.includes(source)) hashes.push(source);
  }
  return hashes;
}

function findInlineScriptTexts(html: string): string[] {
  const texts: string[] = [];
  // The text of the inline script being read; null outside one (or inside a script with `src`).
  let current: string | null = null;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (name === "script") current = "src" in attributes ? null : "";
      },
      ontext(text) {
        if (current !== null) current += text;
      },
      onclosetag(name) {
        if (name !== "script") return;
        if (current !== null && current !== "") texts.push(normaliseNewlines(current));
        current = null;
      },
    },
    { decodeEntities: true },
  );
  parser.end(html);
  return texts;
}

function normaliseNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
