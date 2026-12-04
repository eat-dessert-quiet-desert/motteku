/**
 * リンクの値から表を引く。形の合わない値は DB に問い合わせる前に弾く。
 * Worker の束縛にも Next.js の合図にも触らないので、実 DB のテストから直に呼べる。ページの入口は sheet-entry.ts。
 */
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sheets } from "../db/schema.ts";
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";

export async function findSheetIdByOrganizerToken(db: Db, token: string): Promise<string | null> {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  const hash = await hashLinkToken(token);
  const [row] = await db.select({ id: sheets.id }).from(sheets).where(eq(sheets.organizerTokenHash, hash));
  return row?.id ?? null;
}
