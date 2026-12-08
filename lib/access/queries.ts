/**
 * 入口が表を引くための単行の取得。1行に決まる条件（一意な列）で引く（tests/db-single-row.test.ts が schema と突き合わせる）。
 * 値の形の検査とハッシュ化は sheet-lookup.ts が先に済ませる。
 */
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sheets } from "../db/schema.ts";

/** 幹事用リンクの値のハッシュから表の id を引く。無ければ null。 */
export async function sheetIdByOrganizerTokenHash(db: Db, hash: string): Promise<string | null> {
  const [row] = await db.select({ id: sheets.id }).from(sheets).where(eq(sheets.organizerTokenHash, hash));
  return row?.id ?? null;
}
