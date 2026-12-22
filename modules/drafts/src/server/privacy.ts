// The drafts part of a GDPR deletion (`@softure-ai/privacy`). A draft is about the app's subject, not about the
// people who reviewed it, so a user's deletion keeps the drafts and clears the user ids the module stored itself:
// who asked for a version and who approved or rejected a draft. Content about a person (the subject, the context,
// the text) is the app's to delete, with `deleteDrafts`.
import { ok, type PrivacyContributor } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { eq } from "drizzle-orm";
import { drafts, versions } from "../schema.js";
import type { DraftsContext } from "./options.js";

/** Clears `userId` from every version and decision, in one transaction. */
export async function clearUserFromDrafts(ctx: Pick<DraftsContext, "db">, userId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await tx.update(versions).set({ actorId: null }).where(eq(versions.actorId, userId));
    await tx.update(drafts).set({ decidedBy: null }).where(eq(drafts.decidedBy, userId));
  });
}

export const draftsPrivacyContributor: PrivacyContributor = {
  // Core types `db` as unknown; privacy passes the @softure-ai/db handle or its transaction.
  deleteUserData: async (context, userId) => {
    await clearUserFromDrafts({ db: context.db as Queryable }, userId);
    return ok();
  },
};
