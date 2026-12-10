/**
 * 幹事のページと参加者のページの読み取り。品目ごとの残りは、引き受けの合計を DB で足して出す（画面で足すと行の数だけ読む）。
 * 幹事・参加者とも、画面を開くときはリンクの照合と品目の集計を1回の問い合わせで行う。
 */
import { asc, eq, sql } from "drizzle-orm";
import { participantCredentials } from "../access/participant-lookup.ts";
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

export interface ParticipantPage {
  readonly displayName: string | null;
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

/**
 * 表・本人・数量を同じスナップショットで読む。品目が0件でも表自体は返す。
 * 本人の決め方（同じ表の参加者で、鍵のハッシュが一致する1人）は、回答の保存が使う
 * lib/access/queries.ts の `participantSheetByToken` と同じ。片方を変えたら両方を直す（sheets.db.test.ts が突き合わせる）。
 * 素の SQL にしている理由は docs/selection.md の「参加画面の取得・回答の保存」。
 */
export async function participantViewByToken(
  db: Db,
  token: string,
  key: string | null,
): Promise<ParticipantPage | null> {
  const credentials = await participantCredentials(token, key);
  if (!credentials) return null;
  type Row = Pick<ParticipantPage, "title" | "displayName"> & (OwnItemRow | { id: null });
  const { results } = await db.$client
    .prepare(
      `
      SELECT s.title, p.display_name AS displayName, i.id, i.name, i.required, i.revision,
             COALESCE(SUM(c.quantity), 0) AS claimed,
             SUM(CASE WHEN c.participant_id = p.id THEN c.quantity ELSE 0 END) AS mine
      FROM sheets AS s
      LEFT JOIN participants AS p ON p.sheet_id = s.id AND p.key_hash = ?2
      LEFT JOIN items AS i ON i.sheet_id = s.id
      LEFT JOIN claims AS c ON c.item_id = i.id
      WHERE s.participant_token = ?1
      GROUP BY s.id, i.id
      ORDER BY i.position
    `,
    )
    .bind(credentials.token, credentials.keyHash)
    .all<Row>();
  const sheet = results[0];
  if (!sheet) return null;
  const rows: OwnItemRow[] = [];
  for (const row of results) {
    if (row.id === null) continue;
    const { id, name, required, revision, claimed, mine } = row;
    rows.push({ id, name, required, revision, claimed, mine });
  }
  return { title: sheet.title, displayName: sheet.displayName, items: rows };
}

/** 幹事の編集で使う品目と引き受けの合計。 */
export async function itemRows(db: Db, sheetId: string): Promise<ItemRow[]> {
  return db
    .select({
      ...itemColumns,
      claimed: claimedTotal,
    })
    .from(items)
    .leftJoin(claims, eq(claims.itemId, items.id))
    .where(eq(items.sheetId, sheetId))
    .groupBy(items.id)
    .orderBy(asc(items.position));
}
