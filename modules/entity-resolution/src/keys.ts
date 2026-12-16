// Key normalisation: the typed identifiers an app extracts from an observation (domain, phone, email, social handle,
// tax id, or a type of its own) turned into one canonical text each, so the same business written two ways compares
// equal. Pure and runtime-neutral; a value that cannot be normalised yields `null` and is dropped.
import { foldWords } from "@softure-ai/core";
import { POLISH_ADDRESS_STOP_WORDS, POLISH_NAME_STOP_WORDS, POLISH_PHONE_EXTENSION_MARKERS } from "./pl/words.js";

/** The key types the module knows how to normalise. An app may add its own lower-case types. */
export const BUILT_IN_KEY_TYPES = ["domain", "phone", "email", "social", "tax_id"] as const;
export type BuiltInKeyType = (typeof BUILT_IN_KEY_TYPES)[number];

/** A key type id: a built-in type or the app's own, lower case words joined by `_` (e.g. `booking_id`). */
export const KEY_TYPE_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
export const MAX_KEY_VALUE_LENGTH = 300;

/** A key as the app's extractor returns it, before normalisation. */
export interface RawKey {
  readonly type: string;
  readonly value: string;
}

/** A normalised key: `type` and the canonical `value`. */
export interface EntityKey {
  readonly type: string;
  readonly value: string;
}

export interface NormaliseOptions {
  /** ISO 3166 alpha-2 country of numbers written without a country code, e.g. `PL`. Default `PL`. */
  readonly defaultCountry?: string;
}

/**
 * Calling codes of the countries a phone written without `+` may default to. A country missing here cannot be a
 * default: such numbers are dropped rather than guessed.
 */
export const CALLING_CODES: Readonly<Record<string, string>> = {
  AT: "43",
  BE: "32",
  CH: "41",
  CZ: "420",
  DE: "49",
  DK: "45",
  ES: "34",
  FI: "358",
  FR: "33",
  GB: "44",
  IE: "353",
  IT: "39",
  LT: "370",
  NL: "31",
  NO: "47",
  PL: "48",
  PT: "351",
  SE: "46",
  SK: "421",
  UA: "380",
  US: "1",
  CA: "1",
};

const DEFAULT_COUNTRY = "PL";
const EXTENSION_MARKERS = ["ext", "extension", "x", "#", ...POLISH_PHONE_EXTENSION_MARKERS];
const EXTENSION_PATTERN = new RegExp(`\\s*(?:${EXTENSION_MARKERS.map((marker) => `${marker}\\.?`).join("|")})\\s*\\d+\\s*$`);
const E164_MIN_DIGITS = 8;
const E164_MAX_DIGITS = 15;

/**
 * A host name without scheme, path, port, `www.` and trailing dot, in lower case (IDN as punycode), from a bare domain,
 * a URL or an email address. `null` without a dot or with characters a host cannot have.
 */
export function normaliseDomain(input: string): string | null {
  let text = input.trim().toLowerCase();
  if (text === "") return null;
  const at = text.lastIndexOf("@");
  if (at !== -1 && !text.includes("/")) text = text.slice(at + 1);
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(text)) text = `http://${text}`;
  let host: string;
  try {
    host = new URL(text).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "").replace(/^www\d*\./, "");
  if (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host) || host.startsWith(".") || host.includes("..")) return null;
  return host;
}

/**
 * The number in E.164 (`+48601234567`). Accepts spaces, dashes, dots, brackets, a `00` or `+` international prefix,
 * a trunk `(0)` after the country code and an extension (`ext. 12`, `wew. 12`, `x12`, dropped). A number without a
 * country code gets `defaultCountry`'s, after dropping a national trunk `0`. `null` when the digits cannot be a
 * phone number (fewer than 8 or more than 15).
 */
export function normalisePhone(input: string, options: NormaliseOptions = {}): string | null {
  let text = input.trim().toLowerCase();
  text = text.replace(/^tel:/, "");
  text = text.replace(EXTENSION_PATTERN, "");
  text = text.replace(/\(0\)/g, "");
  if (/[^\d\s+().\-/]/.test(text)) return null;
  const isInternational = text.startsWith("+") || /^00[1-9]/.test(text.replace(/[^\d+]/g, ""));
  let digits = text.replace(/\D/g, "");
  if (isInternational) {
    if (digits.startsWith("00")) digits = digits.slice(2);
  } else {
    const callingCode = CALLING_CODES[(options.defaultCountry ?? DEFAULT_COUNTRY).toUpperCase()];
    if (callingCode === undefined) return null;
    const national = digits.replace(/^0+/, "");
    // Written with the country code but without `+` (`48 601 234 567`): long enough to hold both.
    digits = national.startsWith(callingCode) && national.length >= callingCode.length + 9 ? national : `${callingCode}${national}`;
  }
  if (digits.length < E164_MIN_DIGITS || digits.length > E164_MAX_DIGITS || digits.startsWith("0")) return null;
  return `+${digits}`;
}

/** The address in lower case with its domain normalised. `null` when it is not `local@domain.tld`. */
export function normaliseEmail(input: string): string | null {
  const text = input.trim().replace(/^mailto:/i, "");
  const match = /^([^@\s]+)@([^@\s]+)$/.exec(text);
  if (match === null) return null;
  const domain = normaliseDomain(match[2] ?? "");
  if (domain === null) return null;
  return `${(match[1] ?? "").toLowerCase()}@${domain}`;
}

const SOCIAL_HOSTS: ReadonlyMap<string, string> = new Map([
  ["instagram.com", "instagram"],
  ["instagr.am", "instagram"],
  ["facebook.com", "facebook"],
  ["fb.com", "facebook"],
  ["m.facebook.com", "facebook"],
  ["business.facebook.com", "facebook"],
  ["tiktok.com", "tiktok"],
  ["x.com", "x"],
  ["twitter.com", "x"],
  ["linkedin.com", "linkedin"],
  ["youtube.com", "youtube"],
  ["m.youtube.com", "youtube"],
  ["pinterest.com", "pinterest"],
  ["threads.net", "threads"],
]);

const SOCIAL_PLATFORMS = new Set(SOCIAL_HOSTS.values());
const HANDLE_PATTERN = /^[a-z0-9._-]{1,100}$/;
// First path segments that are pages of the platform, not profiles.
const NON_PROFILE_SEGMENTS = new Set(["p", "reel", "reels", "stories", "explore", "watch", "share", "sharer", "hashtag", "events", "groups", "pages", "people", "home.php", "login"]);

/**
 * `<platform>:<handle>` in lower case, from a profile URL (`https://www.instagram.com/Salon.Ania/?hl=pl`) or from
 * `<platform>:<handle>` / `<platform>:@handle` (`instagram:@salon.ania`). Facebook's numeric profiles become
 * `facebook:id:<n>`, LinkedIn's `linkedin:company:<slug>` or `linkedin:in:<slug>`. A URL of another site becomes
 * `<host>:<first path segment>`. `null` for a post, a search or a page without a handle.
 */
export function normaliseSocialHandle(input: string): string | null {
  const text = input.trim();
  const prefixed = /^([a-z]+):@?([^/\s]+)$/i.exec(text);
  if (prefixed !== null && !text.includes("//")) {
    const platform = (prefixed[1] ?? "").toLowerCase();
    const handle = (prefixed[2] ?? "").toLowerCase();
    return SOCIAL_PLATFORMS.has(platform) && HANDLE_PATTERN.test(handle) ? `${platform}:${handle}` : null;
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segments = url.pathname.split("/").filter((segment) => segment !== "").map((segment) => decodeURIComponent(segment).toLowerCase());
  const platform = SOCIAL_HOSTS.get(host);
  if (platform === "facebook" && segments[0] === "profile.php") {
    const id = url.searchParams.get("id");
    return id !== null && /^\d+$/.test(id) ? `facebook:id:${id}` : null;
  }
  if (platform === "linkedin") {
    const [kind, slug] = segments;
    return (kind === "company" || kind === "in" || kind === "school") && slug !== undefined && HANDLE_PATTERN.test(slug) ? `linkedin:${kind}:${slug}` : null;
  }
  const first = segments[0]?.replace(/^@/, "");
  if (first === undefined || NON_PROFILE_SEGMENTS.has(first) || !HANDLE_PATTERN.test(first)) return null;
  if (platform !== undefined) return `${platform}:${first}`;
  if (!host.includes(".")) return null;
  return `${host}:${first}`;
}

/**
 * A tax id in upper case letters and digits, with the country prefix the number has or `defaultCountry`'s
 * (`PL1234563218` from `123-456-32-18`). `null` with fewer than 5 characters.
 */
export function normaliseTaxId(input: string, options: NormaliseOptions = {}): string | null {
  const text = input.trim().toUpperCase().replace(/[\s.\-/]/g, "");
  if (!/^[A-Z0-9]{5,20}$/.test(text)) return null;
  if (/^[A-Z]{2}/.test(text)) return text;
  return `${(options.defaultCountry ?? DEFAULT_COUNTRY).toUpperCase()}${text}`;
}

/** An app's own key: trimmed, inner whitespace collapsed, lower case. `null` when empty. */
export function normaliseCustomKey(input: string): string | null {
  const text = input.trim().replace(/\s+/g, " ").toLowerCase();
  return text === "" ? null : text;
}

/** The normalised key, or `null` when the type is not a key type id or the value cannot be normalised. */
export function normaliseKey(key: RawKey, options: NormaliseOptions = {}): EntityKey | null {
  if (!KEY_TYPE_PATTERN.test(key.type)) return null;
  const value = normaliseKeyValue(key.type, key.value, options);
  if (value === null || value.length > MAX_KEY_VALUE_LENGTH) return null;
  return { type: key.type, value };
}

function normaliseKeyValue(type: string, value: string, options: NormaliseOptions): string | null {
  switch (type) {
    case "domain":
      return normaliseDomain(value);
    case "phone":
      return normalisePhone(value, options);
    case "email":
      return normaliseEmail(value);
    case "social":
      return normaliseSocialHandle(value);
    case "tax_id":
      return normaliseTaxId(value, options);
    default:
      return normaliseCustomKey(value);
  }
}

// Legal forms and filler words dropped from names before they are compared or blocked on.
const NAME_STOP_WORDS = new Set<string>(["ltd", "llc", "inc", "co", "corp", "gmbh", "ag", "kg", "plc", "the", "and", ...POLISH_NAME_STOP_WORDS]);

/**
 * The name's words, folded (lower case, no accents), legal forms, filler words and single letters (the pieces of
 * dotted abbreviations such as `S.A.`) dropped, in their order.
 */
export function getNameWords(name: string): string[] {
  return foldWords(name)
    .split(" ")
    .filter((word) => word.length > 1 && !NAME_STOP_WORDS.has(word));
}

/** The name's words sorted and joined by single spaces: the form names are compared in. */
export function normaliseName(name: string): string {
  return getNameWords(name).sort().join(" ");
}

/** Words of three or more letters, deduplicated and sorted: what candidates are blocked on. */
export function getNameTokens(name: string): string[] {
  return [...new Set(getNameWords(name).filter((word) => word.length >= 3))].sort();
}

// Street words that carry no identity.
const ADDRESS_STOP_WORDS = new Set<string>(["street", "st", "road", "rd", "avenue", "ave", ...POLISH_ADDRESS_STOP_WORDS]);

/** The address folded to words, street prefixes dropped. `null` when nothing is left. */
export function normaliseAddress(address: string): string | null {
  const words = foldWords(address)
    .split(" ")
    .filter((word) => word !== "" && !ADDRESS_STOP_WORDS.has(word));
  return words.length === 0 ? null : words.join(" ");
}
