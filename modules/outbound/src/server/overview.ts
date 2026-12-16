// A read of every mailbox for an operator's screen: the day's budget, the replies of the last days by kind, and when
// the reply sync last moved.
import { and, count, eq, gte } from "drizzle-orm";
import type { OutboundContext, ReplyKind } from "../contract.js";
import { cursors, replies } from "../schema.js";
import { getSendBudget, type SendBudget } from "./dispatch.js";
import { getOutboundOptions } from "./options.js";

const DAY_MS = 86_400_000;

export interface MailboxOverview {
  readonly mailboxId: string;
  /** The provider's kind, e.g. `gmail`. */
  readonly kind: string;
  readonly budget: SendBudget;
  /** Replies received in the last `days`, by kind. */
  readonly replies: Readonly<Record<ReplyKind, number>>;
  /** When the reply sync last stored the mailbox's history point; `null` before the first sync. */
  readonly syncedAt: Date | null;
}

/** Every mailbox's day, recent replies and last sync. Throws on a database failure. */
export async function getMailboxOverview(ctx: OutboundContext, options: { readonly days?: number } = {}): Promise<MailboxOverview[]> {
  const since = new Date(ctx.clock.now().getTime() - (options.days ?? 7) * DAY_MS);
  const overview: MailboxOverview[] = [];
  for (const mailbox of getOutboundOptions(ctx.config).mailboxes) {
    const budget = await getSendBudget(ctx, mailbox.id);
    if (budget === null) continue;
    const counts = await ctx.db
      .select({ kind: replies.kind, total: count() })
      .from(replies)
      .where(and(eq(replies.mailbox, mailbox.id), gte(replies.receivedAt, since)))
      .groupBy(replies.kind);
    const byKind: Record<ReplyKind, number> = { reply: 0, "auto-reply": 0, bounce: 0, "opt-out": 0 };
    for (const row of counts) byKind[row.kind] = row.total;
    const cursor = await ctx.db.select({ updatedAt: cursors.updatedAt }).from(cursors).where(eq(cursors.mailbox, mailbox.id)).limit(1);
    overview.push({ mailboxId: mailbox.id, kind: mailbox.provider.kind, budget, replies: byKind, syncedAt: cursor[0]?.updatedAt ?? null });
  }
  return overview;
}
