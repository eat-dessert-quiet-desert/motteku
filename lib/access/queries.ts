/**
 * 入口が表を引くための単行の取得。1行に決まる条件（一意な列）で引く（tests/db-single-row.test.ts が schema と突き合わせる）。
 * 値の形の検査とハッシュ化は sheet-lookup.ts・participant-lookup.ts が先に済ませる。
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { participants, sheets } from "../db/schema.ts";

/** 幹事と参加者には、それぞれの画面が使う列だけを返す。 */
export async function organizerSheetByHash(db: Db, hash: string) {
  const [row] = await db
    .select({ id: sheets.id, title: sheets.title, participantToken: sheets.participantToken })
    .from(sheets)
    .where(eq(sheets.organizerTokenHash, hash));
  return row ?? null;
}

export async function participantSheetByToken(db: Db, token: string, keyHash: string | null) {
  const [row] = await db
    .select({
      sheetId: sheets.id,
      title: sheets.title,
      participant: { id: participants.id, displayName: participants.displayName },
    })
    .from(sheets)
    .leftJoin(participants, and(eq(participants.sheetId, sheets.id), eq(participants.keyHash, sql`${keyHash}`)))
    .where(eq(sheets.participantToken, token));
  return row ?? null;
}

export interface ParticipantRow {
  readonly id: string;
  readonly displayName: string;
}

/** 参加者の値のハッシュから、その表の参加者を引く。別の表の参加者・無い値は null。 */
export async function participantByKeyHash(db: Db, sheetId: string, keyHash: string): Promise<ParticipantRow | null> {
  const [row] = await db
    .select({ id: participants.id, displayName: participants.displayName })
    .from(participants)
    .where(and(eq(participants.keyHash, keyHash), eq(participants.sheetId, sheetId)));
  return row ?? null;
}
