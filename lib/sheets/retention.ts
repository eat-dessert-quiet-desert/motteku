import { asc, inArray, lt } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sheets } from "../db/schema.ts";
import { SHEET_RETENTION_DAYS } from "./limits.ts";

/** 期限の古い順に少しずつ削除。対象の選択と削除を1文にし、その間の品目変更や回答を取りこぼさない。 */
export async function expireSheets(db: Db, now: number): Promise<void> {
  const cutoff = new Date(now - SHEET_RETENTION_DAYS * 86_400_000);
  const expired = db
    .select({ id: sheets.id })
    .from(sheets)
    .where(lt(sheets.updatedAt, cutoff))
    .orderBy(asc(sheets.updatedAt))
    .limit(10);
  await db.delete(sheets).where(inArray(sheets.id, expired));
}
