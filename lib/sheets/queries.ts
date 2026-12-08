/**
 * 幹事のページの読み取り。品目ごとの残りは、引き受けの合計を DB で足して出す（画面で足すと行の数だけ読む）。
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
