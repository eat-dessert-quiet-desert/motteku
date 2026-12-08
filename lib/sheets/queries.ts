/**
 * 幹事のページと参加者のページの読み取り。品目ごとの残りは、引き受けの合計を DB で足して出す（画面で足すと行の数だけ読む）。
 */
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { claims, items, sheets } from "../db/schema.ts";

export interface OrganizerView {
  readonly title: string;
  readonly participantToken: string;
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly required: number;
    readonly claimed: number;
    /** 読み込んだ時点の版。品目を直す書き込みに持ち帰る（lib/db/revision.ts）。 */
    readonly revision: number;
  }[];
}

export async function organizerView(db: Db, sheetId: string): Promise<OrganizerView | null> {
  const [sheet] = await db
    .select({ title: sheets.title, participantToken: sheets.participantToken })
    .from(sheets)
    .where(eq(sheets.id, sheetId));
  if (sheet === undefined) return null;
  const rows = await db
    .select({
      id: items.id,
      name: items.name,
      required: items.required,
      claimed: sql<number>`coalesce(sum(${claims.quantity}), 0)`.mapWith(Number),
      revision: items.revision,
    })
    .from(items)
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(items.sheetId, sheetId))
    .groupBy(items.id)
    .orderBy(asc(items.position));
  return { ...sheet, items: rows };
}

export interface ParticipantView {
  readonly title: string;
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly required: number;
    /** 全員の引き受けの合計（自分の分を含む）。 */
    readonly claimed: number;
    /** そのうち自分の分。参加していなければ 0。 */
    readonly mine: number;
    /** 読み込んだ時点の版。引き受けの書き込みに持ち帰る（lib/db/claims.ts）。 */
    readonly revision: number;
  }[];
}

/** 参加者のページ。ほかの参加者の表示名は読まない（参加用リンクは共有された相手も開ける）。 */
export async function participantView(
  db: Db,
  sheetId: string,
  participantId: string | null,
): Promise<ParticipantView | null> {
  const [sheet] = await db.select({ title: sheets.title }).from(sheets).where(eq(sheets.id, sheetId));
  if (sheet === undefined) return null;
  const rows = await db
    .select({
      id: items.id,
      name: items.name,
      required: items.required,
      claimed: sql<number>`coalesce(sum(${claims.quantity}), 0)`.mapWith(Number),
      mine: sql<number>`coalesce(sum(case when ${claims.participantId} = ${participantId ?? ""} then ${claims.quantity} else 0 end), 0)`.mapWith(
        Number,
      ),
      revision: items.revision,
    })
    .from(items)
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(items.sheetId, sheetId))
    .groupBy(items.id)
    .orderBy(asc(items.position));
  return { ...sheet, items: rows };
}

/** 参加者がいま引き受けている数（品目の id → 数）。送られてきた数と比べ、変わった品目だけを書くために使う。 */
export async function ownQuantities(db: Db, participantId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ itemId: claims.itemId, quantity: claims.quantity })
    .from(claims)
    .where(eq(claims.participantId, participantId));
  return new Map(rows.map((r) => [r.itemId, r.quantity]));
}
