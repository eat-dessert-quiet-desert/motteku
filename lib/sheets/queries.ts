/**
 * 幹事のページと参加者のページの読み取り。品目ごとの残りは、引き受けの合計を DB で足して出す（画面で足すと行の数だけ読む）。
 * 幹事の表ではリンクの照合と品目の集計を1回の問い合わせで行う。
 */
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { claims, items, sheets } from "../db/schema.ts";

/** 品目1つと埋まり具合。 */
export interface ItemRow {
  readonly id: string;
  readonly name: string;
  readonly required: number;
  /** 全員の引き受けの合計。 */
  readonly claimed: number;
  /** 読み込んだ時点の版。品目を直す書き込み・引き受けの書き込みに持ち帰る（lib/db/revision.ts・lib/db/claims.ts）。 */
  readonly revision: number;
}

/** 参加者から見た品目。 */
export interface OwnItemRow extends ItemRow {
  /** `claimed` のうち自分の分。参加していなければ 0。 */
  readonly mine: number;
}

export interface OrganizerView {
  readonly title: string;
  readonly participantToken: string;
  readonly items: readonly ItemRow[];
}

export interface ParticipantView {
  readonly title: string;
  readonly items: readonly OwnItemRow[];
}

const itemColumns = {
  id: items.id,
  name: items.name,
  required: items.required,
  revision: items.revision,
};
const claimedTotal = sql<number>`coalesce(sum(${claims.quantity}), 0)`.mapWith(Number);

/** 品目が0行の既存の表と、リンクが一致しない表を区別する。 */
export async function organizerViewByHash(db: Db, hash: string): Promise<OrganizerView | null> {
  const rows = await db
    .select({
      title: sheets.title,
      participantToken: sheets.participantToken,
      item: itemColumns,
      claimed: claimedTotal,
    })
    .from(sheets)
    .leftJoin(items, eq(items.sheetId, sheets.id))
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(sheets.organizerTokenHash, hash))
    .groupBy(sheets.id, items.id)
    .orderBy(asc(items.position));
  const sheet = rows[0];
  if (!sheet) return null;
  return {
    title: sheet.title,
    participantToken: sheet.participantToken,
    items: rows.flatMap(({ item, claimed }) => (item ? [{ ...item, claimed }] : [])),
  };
}

/** 品目を並び順で、引き受けの合計つきで引く。`participantId` の分を `mine` に分けて足す（null なら 0）。 */
export async function itemRows(db: Db, sheetId: string, participantId: string | null): Promise<OwnItemRow[]> {
  const own = sql`case when ${claims.participantId} = ${participantId ?? ""} then ${claims.quantity} else 0 end`;
  return db
    .select({
      ...itemColumns,
      claimed: claimedTotal,
      mine: sql<number>`coalesce(sum(${own}), 0)`.mapWith(Number),
    })
    .from(items)
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(items.sheetId, sheetId))
    .groupBy(items.id)
    .orderBy(asc(items.position));
}
