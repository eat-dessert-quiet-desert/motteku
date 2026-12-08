/**
 * 入口が表を引くための単行の取得。1行に決まる条件（一意な列）で引く（tests/db-single-row.test.ts が schema と突き合わせる）。
 * 値の形の検査とハッシュ化は sheet-lookup.ts・participant-lookup.ts が先に済ませる。
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { participants, sheets } from "../db/schema.ts";

/** 幹事用リンクの値のハッシュから表の id を引く。無ければ null。 */
export async function sheetIdByOrganizerTokenHash(db: Db, hash: string): Promise<string | null> {
  const [row] = await db.select({ id: sheets.id }).from(sheets).where(eq(sheets.organizerTokenHash, hash));
  return row?.id ?? null;
}

/** 参加用リンクの値から表の id を引く。無ければ null。 */
export async function sheetIdByParticipantToken(db: Db, token: string): Promise<string | null> {
  const [row] = await db.select({ id: sheets.id }).from(sheets).where(eq(sheets.participantToken, token));
  return row?.id ?? null;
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
