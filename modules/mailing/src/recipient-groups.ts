// The recipient's mailbox provider group: the delivery ledger stores it with every claim, so rates can be read per
// provider (Gmail grades a sender on its own) without storing a domain, which for a business would name the company.

/** A group name: kebab-case, at most 32 characters, e.g. `gmail` or `free-mail`. */
export const RECIPIENT_GROUP = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_RECIPIENT_GROUP_LENGTH = 32;

/** The group of a recipient on one of the app's own sender domains (`from`, `senders`). */
export const OWN_RECIPIENT_GROUP = "own";
/** The group of every domain no group lists: mostly businesses on their own domain. */
export const OTHER_RECIPIENT_GROUP = "other";

/** Groups by domain; a domain listed under two groups belongs to the first. */
export type RecipientGroups = Readonly<Record<string, readonly string[]>>;

/**
 * The built-in groups: the big mailbox providers, which filter on their own data, and regional free mail. Spread it
 * to add a group: `mailing({ recipientGroups: { ...DEFAULT_RECIPIENT_GROUPS, seznam: ["seznam.cz"] } })`.
 */
export const DEFAULT_RECIPIENT_GROUPS: RecipientGroups = {
  gmail: ["gmail.com", "googlemail.com"],
  outlook: ["outlook.com", "hotmail.com", "live.com", "msn.com", "hotmail.co.uk", "hotmail.de", "hotmail.fr", "outlook.de", "outlook.fr", "live.co.uk"],
  icloud: ["icloud.com", "me.com", "mac.com"],
  yahoo: ["yahoo.com", "ymail.com", "rocketmail.com", "yahoo.co.uk", "yahoo.de", "yahoo.fr"],
  "free-mail": [
    "wp.pl",
    "o2.pl",
    "onet.pl",
    "op.pl",
    "vp.pl",
    "onet.eu",
    "poczta.onet.pl",
    "interia.pl",
    "interia.eu",
    "gazeta.pl",
    "tlen.pl",
    "poczta.fm",
    "gmx.de",
    "gmx.net",
    "web.de",
    "t-online.de",
    "seznam.cz",
    "libero.it",
    "orange.fr",
    "free.fr",
    "laposte.net",
    "mail.ru",
    "yandex.ru",
    "proton.me",
    "protonmail.com",
    "aol.com",
  ],
};

/** Whether `name` can be a group name. */
export function isRecipientGroup(name: string): boolean {
  return name.length <= MAX_RECIPIENT_GROUP_LENGTH && RECIPIENT_GROUP.test(name);
}

/** The domain of an address, lower-cased and without a trailing dot; `""` when there is no `@`. */
export function getAddressDomain(address: string): string {
  const at = address.lastIndexOf("@");
  return at === -1 ? "" : address.slice(at + 1).trim().toLowerCase().replace(/\.$/, "");
}

export interface RecipientGroupOptions {
  /** Default `DEFAULT_RECIPIENT_GROUPS`. */
  readonly groups?: RecipientGroups | undefined;
  /** The app's own domains (`from`, `senders`); a recipient there is `own`. */
  readonly ownDomains?: readonly string[];
}

/** The group of `address`: `own`, the first group that lists its domain, else `other`. */
export function getRecipientGroup(address: string, options: RecipientGroupOptions = {}): string {
  const domain = getAddressDomain(address);
  if ((options.ownDomains ?? []).some((own) => own.toLowerCase() === domain)) return OWN_RECIPIENT_GROUP;
  for (const [group, domains] of Object.entries(options.groups ?? DEFAULT_RECIPIENT_GROUPS)) {
    if (domains.some((listed) => listed.toLowerCase() === domain)) return group;
  }
  return OTHER_RECIPIENT_GROUP;
}
