/**
 * リンクの値から表を引く。形の合わない値は DB に問い合わせる前に弾く。
 * Worker の束縛にも Next.js の合図にも触らないので、実 DB のテストから直に呼べる。ページの入口は sheet-entry.ts。
 */
import type { Db } from "../db/client.ts";
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";
import { sheetIdByOrganizerTokenHash } from "./queries.ts";

export async function findSheetIdByOrganizerToken(db: Db, token: string): Promise<string | null> {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  return sheetIdByOrganizerTokenHash(db, await hashLinkToken(token));
}
