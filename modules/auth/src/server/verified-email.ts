// Whether an account has proven that it owns its email address. Password registration does not
// confirm the address, so the address alone links nothing that was recorded under it before the
// account existed (a waitlist sign-up, consents keyed by email). Two records prove it: a provider
// identity whose verified email is the account's, and an invitation mailed to the address and
// accepted by this account. The account's email never changes, so a proof once recorded stays valid.
import type { Queryable } from "@softure-ai/db";
import { and, eq, exists, or } from "drizzle-orm";
import { identities, invitations, users } from "../schema.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The account's email (trimmed and lowercased, as auth stores it) when the account has proven it owns
 * the address; null for an account without that proof, an unknown id or one that is not a UUID.
 */
export async function findVerifiedAccountEmail(db: Queryable, userId: string): Promise<string | null> {
  if (!UUID.test(userId)) return null;
  const hasVerifiedIdentity = exists(
    db.select({ userId: identities.userId }).from(identities).where(and(eq(identities.userId, users.id), eq(identities.email, users.email))),
  );
  const hasAcceptedInvitation = exists(
    db
      .select({ id: invitations.id })
      .from(invitations)
      .where(and(eq(invitations.acceptedUserId, users.id), eq(invitations.email, users.email))),
  );
  const [account] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), or(hasVerifiedIdentity, hasAcceptedInvitation)))
    .limit(1);
  return account?.email ?? null;
}
