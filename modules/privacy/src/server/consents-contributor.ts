// The privacy module's own part of a GDPR export and deletion: the consent ledger. A user's
// consents are the rows of their account and, once the account has proven it owns its address
// (`findVerifiedAccountEmail`), the rows of that address recorded before the account existed (a
// waitlist sign-up). Registering with someone's address must not hand over or erase their consents.
import { findVerifiedAccountEmail } from "@softure-ai/auth/server";
import { ok, type ModuleContext, type Ok, type PrivacyContributor } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { asc, eq, or, type SQL } from "drizzle-orm";
import type { ConsentRecord } from "../contract.js";
import { consents } from "../schema.js";
import { toConsentRecord } from "./consents.js";
import { getEmailKey } from "./email-key.js";

/** What privacy holds about one user, as it appears in their export. */
export interface PrivacyUserData {
  /** Every consent given or withdrawn, oldest first; `subject` says whether it names the account or its email. */
  readonly consents: readonly (ConsentRecord & { readonly subject: "account" | "email" })[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The rows of the account and of its proven email; null for an id that is not a UUID. */
async function matchUserConsents(db: Queryable, userId: string): Promise<SQL | null> {
  if (!UUID.test(userId)) return null;
  const email = await findVerifiedAccountEmail(db, userId);
  if (email === null) return eq(consents.userId, userId);
  return or(eq(consents.userId, userId), eq(consents.emailKey, getEmailKey(email))) ?? null;
}

export async function exportConsentUserData(context: ModuleContext, userId: string): Promise<Ok<PrivacyUserData>> {
  // Core types `db` as unknown; privacy passes the @softure-ai/db handle or its transaction.
  const db = context.db as Queryable;
  const condition = await matchUserConsents(db, userId);
  if (condition === null) return ok({ consents: [] });
  const rows = await db.select().from(consents).where(condition).orderBy(asc(consents.recordedAt), asc(consents.id));
  return ok({ consents: rows.map((row) => ({ ...toConsentRecord(row), subject: row.userId === null ? "email" : "account" })) });
}

/** Deletes the user's consents: with the data gone there is nothing left to prove consent for. */
export async function deleteConsentUserData(context: ModuleContext, userId: string): Promise<Ok<undefined>> {
  const db = context.db as Queryable;
  const condition = await matchUserConsents(db, userId);
  if (condition !== null) await db.delete(consents).where(condition);
  return ok();
}

export const privacyConsentsContributor: PrivacyContributor = {
  exportUserData: exportConsentUserData,
  deleteUserData: deleteConsentUserData,
};
