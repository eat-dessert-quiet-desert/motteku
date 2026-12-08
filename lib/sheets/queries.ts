/**
 * 幹事のページと参加者のページの読み取り。品目ごとの残りは、引き受けの合計を DB で足して出す（画面で足すと行の数だけ読む）。
 * 品目と埋まり具合の集計は、どちらのページも同じ関数（`itemRows`）で引く。表の行は、それぞれのページが見せる列だけを主キーで引く。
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

/** 品目を並び順で、引き受けの合計つきで引く。`participantId` の分を `mine` に分けて足す（null なら 0）。 */
async function itemRows(db: Db, sheetId: string, participantId: string | null): Promise<OwnItemRow[]> {
  const own = sql`case when ${claims.participantId} = ${participantId ?? ""} then ${claims.quantity} else 0 end`;
  return db
    .select({
      id: items.id,
      name: items.name,
      required: items.required,
      claimed: sql<number>`coalesce(sum(${claims.quantity}), 0)`.mapWith(Number),
      mine: sql<number>`coalesce(sum(${own}), 0)`.mapWith(Number),
      revision: items.revision,
    })
    .from(items)
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(items.sheetId, sheetId))
    .groupBy(items.id)
    .orderBy(asc(items.position));
}

export async function organizerView(db: Db, sheetId: string): Promise<OrganizerView | null> {
  const [sheet] = await db
    .select({ title: sheets.title, participantToken: sheets.participantToken })
    .from(sheets)
    .where(eq(sheets.id, sheetId));
  if (sheet === undefined) return null;
  const rows = await itemRows(db, sheetId, null);
  return {
    ...sheet,
    items: rows.map(({ id, name, required, claimed, revision }) => ({ id, name, required, claimed, revision })),
  };
}

/** 参加者のページ。ほかの参加者の表示名も、参加用リンクの値も読まない（参加用リンクは共有された相手も開ける）。 */
export async function participantView(
  db: Db,
  sheetId: string,
  participantId: string | null,
): Promise<ParticipantView | null> {
  const [sheet] = await db.select({ title: sheets.title }).from(sheets).where(eq(sheets.id, sheetId));
  return sheet === undefined ? null : { ...sheet, items: await itemRows(db, sheetId, participantId) };
}

/** 参加者がいま引き受けている数（品目の id → 数）。送られてきた数と比べ、変わった品目だけを書くために使う。 */
export async function ownQuantities(db: Db, participantId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ itemId: claims.itemId, quantity: claims.quantity })
    .from(claims)
    .where(eq(claims.participantId, participantId));
  return new Map(rows.map((r) => [r.itemId, r.quantity]));
}
