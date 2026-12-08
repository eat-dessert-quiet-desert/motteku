/**
 * 参加用リンクの値から表を、参加者の値からその表の参加者を引く。形の合わない値は DB に問い合わせる前に弾く。
 * Worker の束縛にも Next.js の合図にも触らないので、実 DB のテストから直に呼べる。ページの入口は sheet-entry.ts。
 */
import type { Db } from "../db/client.ts";
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";
import { participantByKeyHash, sheetIdByParticipantToken, type ParticipantRow } from "./queries.ts";

export type { ParticipantRow } from "./queries.ts";

export async function findSheetIdByParticipantToken(db: Db, token: string): Promise<string | null> {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  return sheetIdByParticipantToken(db, token);
}

/** `key` はその参加者のブラウザだけが持つ値。DB にはハッシュしか無いので、ハッシュにして引く。 */
export async function findParticipantByKey(db: Db, sheetId: string, key: string): Promise<ParticipantRow | null> {
  if (!LINK_TOKEN_PATTERN.test(key)) return null;
  return participantByKeyHash(db, sheetId, await hashLinkToken(key));
}
