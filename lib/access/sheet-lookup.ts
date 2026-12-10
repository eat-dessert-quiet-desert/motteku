/**
 * リンクの値から表を引く。形の合わない値は DB に問い合わせる前に弾く。
 * Worker の束縛にも Next.js の合図にも触らないので、実 DB のテストから直に呼べる。ページの入口は sheet-entry.ts。
 */
import type { Db } from "../db/client.ts";
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";
import { organizerSheetByHash } from "./queries.ts";

export function organizerHash(token: string) {
  return LINK_TOKEN_PATTERN.test(token) ? hashLinkToken(token) : null;
}

export async function findSheetByOrganizerToken(db: Db, token: string) {
  const hash = await organizerHash(token);
  return hash === null ? null : organizerSheetByHash(db, hash);
}
