/**
 * 表と品目を1回の batch で書く。途中で落ちて品目の無い表が残らないよう、D1 の batch（1つのトランザクション）に載せる。
 * 幹事用リンクの値はハッシュだけを持ち、値そのものは作った幹事に1回だけ返す（lib/db/schema.ts）。
 */
import { hashLinkToken, newLinkToken } from "../access/link-token.ts";
import type { Db } from "../db/client.ts";
import { items, sheets } from "../db/schema.ts";
import type { SheetInput } from "./input.ts";

export async function insertSheet(db: Db, input: SheetInput): Promise<{ organizerToken: string }> {
  const organizerToken = newLinkToken();
  const sheetId = crypto.randomUUID();
  const sheet = db.insert(sheets).values({
    id: sheetId,
    title: input.title,
    organizerTokenHash: await hashLinkToken(organizerToken),
    participantToken: newLinkToken(),
  });
  const rows = db
    .insert(items)
    .values(input.items.map((item, position) => ({ sheetId, name: item.name, required: item.required, position })));
  await db.batch([sheet, rows]);
  return { organizerToken };
}
