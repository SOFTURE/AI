import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Encrypter, generateIdentity, identityToRecipient } from "age-encryption";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchBackup, resolveKey, verifyBackup, type StoreConfig } from "@softure-ai/backup/offsite";
import { BUCKET, READER, REGION, startFakeS3, type FakeS3 } from "./support/fake-s3.js";

const NOW = new Date("2026-11-09T05:00:00Z");
const REAL_KEY = "acme-app/db-20261109T031700Z.dump.age";
const FUTURE_KEY = "acme-app/db-29991231T235959Z.dump.age";

let s3: FakeS3;
let dir: string;
let identity: string;
let store: StoreConfig;

async function encrypt(text: string): Promise<Buffer> {
  const encrypter = new Encrypter();
  encrypter.addRecipient(await identityToRecipient(identity));
  return Buffer.from(await encrypter.encrypt(text));
}

beforeEach(async () => {
  s3 = await startFakeS3();
  dir = mkdtempSync(join(tmpdir(), "softure-backup-newest-"));
  identity = await generateIdentity();
  store = { endpoint: new URL(s3.endpoint), region: REGION, bucket: BUCKET, prefix: "acme-app", accessKeyId: READER.id, secretAccessKey: READER.secret };
  s3.objects.set(REAL_KEY, await encrypt("PGDMP the real dump"));
  s3.objects.set(FUTURE_KEY, await encrypt("PGDMP a dump dated in the future"));
});

afterEach(async () => {
  await s3.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("the newest off-site copy is never dated in the future", () => {
  it("resolves the newest key dated at or before now, skipping one dated later", async () => {
    expect(await resolveKey(store, "database", undefined, {}, NOW)).toEqual({
      ok: true,
      value: { key: REAL_KEY, takenAt: new Date("2026-11-09T03:17:00Z") },
    });
  });

  it("keeps a key dated within the clock-skew allowance of now", async () => {
    const skewed = "acme-app/db-20261109T050400Z.dump.age";
    s3.objects.set(skewed, await encrypt("PGDMP a dump from a clock running ahead"));
    expect(await resolveKey(store, "database", undefined, {}, NOW)).toEqual({ ok: true, value: { key: skewed, takenAt: new Date("2026-11-09T05:04:00Z") } });
  });

  it("says there is no backup when every key is dated in the future", async () => {
    s3.objects.delete(REAL_KEY);
    expect(await resolveKey(store, "database", undefined, {}, NOW)).toEqual({ ok: false, problem: "no database backup is stored under acme-app/" });
  });

  it("still resolves a key the operator names, whatever its date", async () => {
    expect(await resolveKey(store, "database", FUTURE_KEY, {}, NOW)).toEqual({ ok: true, value: { key: FUTURE_KEY, takenAt: new Date("2999-12-31T23:59:59Z") } });
  });

  it("fetches the real newest copy, not the one dated in the future", async () => {
    const out = join(dir, "db.dump");
    expect(await fetchBackup({ store, identities: [identity], kind: "database", out, now: NOW })).toEqual({ ok: true, value: { key: REAL_KEY, out } });
    expect(readFileSync(out, "utf8")).toBe("PGDMP the real dump");
  });

  it("verifies the real newest copy, not the one dated in the future", async () => {
    s3.objects.set(REAL_KEY, Buffer.from("not an age file"));
    const verified = await verifyBackup({
      store,
      identities: [identity],
      adminUrl: "postgres://localhost/postgres",
      tables: [],
      pgRestore: "pg_restore",
      env: {},
      now: NOW,
    });
    expect(verified.ok).toBe(false);
    expect(verified.ok ? "" : verified.problem).toMatch(new RegExp(`^cannot decrypt ${REAL_KEY} with this identity`));
  });
});
