// What kind of mailbox an address names, from its text alone: a role or function mailbox (data protection, legal,
// technical, no-reply) that must not get a one-to-one sales mail, or a placeholder copied from a page template. No
// network call, so an app can rank several addresses of one business with it.
import { isSingleAddress } from "../address.js";
import { getAddressDomain } from "../recipient-groups.js";

/** Local parts of role mailboxes; generic contact addresses (`info`, `contact`, `office`) are left out on purpose. */
export const DEFAULT_ROLE_LOCAL_PARTS: readonly string[] = [
  "abuse",
  "do-not-reply",
  "donotreply",
  "dpo",
  "gdpr",
  "hostmaster",
  "iod",
  "mailer-daemon",
  "no-reply",
  "no_reply",
  "noreply",
  "postmaster",
  "privacy",
  "rodo",
  "webmaster",
];

/** Local parts that page templates ship as sample addresses. */
export const DEFAULT_PLACEHOLDER_LOCAL_PARTS: readonly string[] = [
  "email",
  "example",
  "john.doe",
  "name",
  "test",
  "user",
  "your",
  "your.email",
  "your.name",
  "youremail",
  "yourname",
];

/** Domains that page templates ship as sample addresses; RFC 2606 domains stay out (apps use them as fixtures). */
export const DEFAULT_PLACEHOLDER_DOMAINS: readonly string[] = ["domain.com", "yourcompany.com", "yourdomain.com", "your-domain.com"];

export interface RoleAddressOptions {
  /** Replaces `DEFAULT_ROLE_LOCAL_PARTS`. */
  readonly roleLocalParts?: readonly string[] | undefined;
}

export interface PlaceholderAddressOptions {
  /** Replaces `DEFAULT_PLACEHOLDER_LOCAL_PARTS`. */
  readonly placeholderLocalParts?: readonly string[] | undefined;
  /** Replaces `DEFAULT_PLACEHOLDER_DOMAINS`. */
  readonly placeholderDomains?: readonly string[] | undefined;
}

/** True when the address is well-formed and its local part (any case, without a `+tag`) names a role mailbox. */
export function isRoleAddress(address: string, options: RoleAddressOptions = {}): boolean {
  const localPart = getComparableLocalPart(address);
  return localPart !== null && hasEntry(options.roleLocalParts ?? DEFAULT_ROLE_LOCAL_PARTS, localPart);
}

/** True when the address is well-formed and its local part or its domain is a template sample. */
export function isPlaceholderAddress(address: string, options: PlaceholderAddressOptions = {}): boolean {
  const localPart = getComparableLocalPart(address);
  if (localPart === null) return false;
  if (hasEntry(options.placeholderLocalParts ?? DEFAULT_PLACEHOLDER_LOCAL_PARTS, localPart)) return true;
  return hasEntry(options.placeholderDomains ?? DEFAULT_PLACEHOLDER_DOMAINS, getAddressDomain(address.trim()));
}

/** The lower-case local part without a `+tag`; null for a malformed address. */
function getComparableLocalPart(address: string): string | null {
  const trimmed = address.trim();
  if (!isSingleAddress(trimmed)) return null;
  const localPart = trimmed.slice(0, trimmed.lastIndexOf("@")).toLowerCase();
  const plus = localPart.indexOf("+");
  return plus > 0 ? localPart.slice(0, plus) : localPart;
}

function hasEntry(list: readonly string[], value: string): boolean {
  return list.some((entry) => entry.trim().toLowerCase().replace(/\.$/, "") === value);
}
