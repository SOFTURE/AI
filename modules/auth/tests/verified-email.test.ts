// An account's email counts as its own only with a proof: a provider identity with the same verified
// email, or an invitation mailed to the address and accepted by the account. Registration alone is none.
import { identities, invitations } from "@softure-ai/auth";
import { findVerifiedAccountEmail, registerUser } from "@softure-ai/auth/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLIENT, createTestAuth, NOW, PASSWORD, type TestAuth } from "./support.js";

const TOKEN_HASH = "a".repeat(64);

describe("findVerifiedAccountEmail", () => {
  let test: TestAuth;
  let userId: string;

  beforeEach(async () => {
    test = await createTestAuth();
    const registered = await registerUser(test.ctx, { email: "Ada@Example.com", password: PASSWORD, hasConsented: true, clientKey: CLIENT });
    if (!registered.ok) throw new Error(`registration failed with ${registered.error}`);
    userId = registered.value.user.id;
  });
  afterEach(() => test.database.close());

  const addIdentity = (email: string) =>
    test.ctx.db.insert(identities).values({ provider: "google", subject: "ada-subject", userId, email, createdAt: NOW, lastLoginAt: NOW });

  const addInvitation = (email: string, acceptedUserId: string | null) =>
    test.ctx.db.insert(invitations).values({
      email,
      tokenHash: TOKEN_HASH,
      createdAt: NOW,
      expiresAt: new Date(NOW.getTime() + 60_000),
      acceptedAt: acceptedUserId === null ? null : NOW,
      acceptedUserId,
    });

  it("is null for an account that only registered with a password", async () => {
    expect(await findVerifiedAccountEmail(test.ctx.db, userId)).toBeNull();
  });

  it("is the account's email when a provider identity verified the same address", async () => {
    await addIdentity("ada@example.com");
    expect(await findVerifiedAccountEmail(test.ctx.db, userId)).toBe("ada@example.com");
  });

  it("is null when the provider identity verified another address", async () => {
    await addIdentity("ada@elsewhere.example");
    expect(await findVerifiedAccountEmail(test.ctx.db, userId)).toBeNull();
  });

  it("is the account's email when the account accepted an invitation mailed to it", async () => {
    await addInvitation("ada@example.com", userId);
    expect(await findVerifiedAccountEmail(test.ctx.db, userId)).toBe("ada@example.com");
  });

  it("is null for an invitation to the address that this account did not accept", async () => {
    await addInvitation("ada@example.com", null);
    expect(await findVerifiedAccountEmail(test.ctx.db, userId)).toBeNull();
  });

  it("is null for an unknown id and for one that is not a UUID", async () => {
    expect(await findVerifiedAccountEmail(test.ctx.db, "00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await findVerifiedAccountEmail(test.ctx.db, "not-a-uuid")).toBeNull();
  });
});
