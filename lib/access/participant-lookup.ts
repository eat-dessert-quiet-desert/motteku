/**
 * 参加用リンクの値から表を、参加者の値からその表の参加者を引く。形の合わない値は DB に問い合わせる前に弾く。
 * Worker の束縛にも Next.js の合図にも触らないので、実 DB のテストから直に呼べる。ページの入口は sheet-entry.ts。
 */
import type { Db } from "../db/client.ts";
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";
import { participantSheetByToken } from "./queries.ts";

export async function participantCredentials(token: string, key: string | null) {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  const keyHash = key && LINK_TOKEN_PATTERN.test(key) ? await hashLinkToken(key) : null;
  return { token, keyHash };
}

export async function findSheetByParticipantToken(db: Db, token: string, key: string | null) {
  const credentials = await participantCredentials(token, key);
  return credentials && participantSheetByToken(db, credentials.token, credentials.keyHash);
}
