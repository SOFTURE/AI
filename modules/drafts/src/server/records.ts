// From rows to the module's records, and the lookups every write starts from.
import type { Queryable } from "@softure-ai/db";
import { asc, eq } from "drizzle-orm";
import type { Draft, DraftRecord, DraftVersion } from "../contract.js";
import { drafts, versions, type DraftRow, type VersionRow } from "../schema.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a string shaped like a draft id; anything else cannot name a draft and is never sent to the database. */
export function isDraftId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function toDraft(row: DraftRow): Draft {
  return {
    id: row.id,
    kind: row.kind,
    subjectId: row.subjectId,
    context: row.context,
    title: row.title,
    body: row.body,
    status: row.status,
    version: row.version,
    sendAt: row.sendAt,
    remindAt: row.remindAt,
    errorCode: row.errorCode,
    externalId: row.externalId,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    sentAt: row.sentAt,
    supersededBy: row.supersededBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toVersion(row: VersionRow): DraftVersion {
  return {
    version: row.version,
    source: row.source,
    title: row.title,
    body: row.body,
    feedback: row.feedback,
    actorId: row.actorId,
    model: row.model,
    createdAt: row.createdAt,
  };
}

/** The draft row, locked for the rest of the transaction when `lock` is set; undefined for an unknown id. */
export async function findDraftRow(db: Queryable, id: string, lock = false): Promise<DraftRow | undefined> {
  if (!isDraftId(id)) return undefined;
  const query = db.select().from(drafts).where(eq(drafts.id, id));
  const [row] = lock ? await query.for("update") : await query;
  return row;
}

/** The draft with every version, oldest first. */
export async function readDraftRecord(db: Queryable, row: DraftRow): Promise<DraftRecord> {
  const rows = await db.select().from(versions).where(eq(versions.draftId, row.id)).orderBy(asc(versions.version));
  return { ...toDraft(row), versions: rows.map(toVersion) };
}
