// The waitlist part of a GDPR export and deletion (`@softure-ai/privacy`): the sign-up of the
// account's email address. Sign-ups have no account of their own, so the account's email links them,
// but only once the account has proven it owns the address (`findVerifiedAccountEmail`): registering
// with someone's address must not hand over or erase their sign-up. The consents recorded for the
// sign-up are privacy's own part.
import { findVerifiedAccountEmail } from "@softure-ai/auth/server";
import { ok, type ModuleContext, type Ok, type PrivacyContributor } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { eq } from "drizzle-orm";
import { signups } from "../schema.js";

/** What the waitlist holds about one user, as it appears in their export. */
export interface WaitlistUserData {
  readonly signup: {
    readonly scopes: readonly string[];
    readonly placement: string;
    readonly createdAt: Date;
    readonly updatedAt: Date;
    /** Null while the first request waits for its confirmation link. */
    readonly confirmedAt: Date | null;
    /** The scopes of a request that waits for its link, or null. */
    readonly pendingScopes: readonly string[] | null;
    /** The acquisition channel of the first sign-up, or null. */
    readonly channel: string | null;
  } | null;
}

export async function exportWaitlistUserData(context: ModuleContext, userId: string): Promise<Ok<WaitlistUserData>> {
  // Core types `db` as unknown; privacy passes the @softure-ai/db handle or its transaction.
  const db = context.db as Queryable;
  const email = await findVerifiedAccountEmail(db, userId);
  if (email === null) return ok({ signup: null });
  const [row] = await db
    .select({
      scopes: signups.scopes,
      placement: signups.placement,
      createdAt: signups.createdAt,
      updatedAt: signups.updatedAt,
      confirmedAt: signups.confirmedAt,
      pendingScopes: signups.pendingScopes,
      channel: signups.channel,
    })
    .from(signups)
    .where(eq(signups.email, email));
  return ok({ signup: row ?? null });
}

export async function deleteWaitlistUserData(context: ModuleContext, userId: string): Promise<Ok<undefined>> {
  const db = context.db as Queryable;
  const email = await findVerifiedAccountEmail(db, userId);
  if (email !== null) await db.delete(signups).where(eq(signups.email, email));
  return ok();
}

export const waitlistPrivacyContributor: PrivacyContributor = {
  exportUserData: exportWaitlistUserData,
  deleteUserData: deleteWaitlistUserData,
};
