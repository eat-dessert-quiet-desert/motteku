/**
 * 表と品目を1回の batch で書く。途中で落ちて品目の無い表が残らないよう、D1 の batch（1つのトランザクション）に載せる。
 * 幹事用リンクの値はハッシュだけを持ち、値そのものは作った幹事に1回だけ返す（lib/db/schema.ts）。
 */
import { hashLinkToken, newLinkToken, organizerTokenFromIntent } from "../access/link-token.ts";
import { sheetIdByOrganizerTokenHash } from "../access/queries.ts";
import { isUniqueViolation } from "../db/errors.ts";
import type { Db } from "../db/client.ts";
import { items, sheets } from "../db/schema.ts";
import type { SheetInput } from "./input.ts";

export class DifferentSheetInput extends Error {}

/** 同じフォームの鍵と作成時の入力なら、後で品目が編集されても同じ表を返す。 */
export async function insertSheet(
  db: Db,
  input: SheetInput,
  intent = newLinkToken(),
): Promise<{ organizerToken: string }> {
  if (input.items.length === 0) throw new RangeError("品目が必要です");
  const organizerToken = await organizerTokenFromIntent(intent);
  const organizerTokenHash = await hashLinkToken(organizerToken);
  // 主キーを作成時の入力の指紋にする。別フォームの同一入力は別の表になる。
  const sheetId = await hashLinkToken(
    JSON.stringify([intent, input.title, input.items.map((i) => [i.name, i.required])]),
  );
  const sheet = db.insert(sheets).values({
    id: sheetId,
    title: input.title,
    organizerTokenHash,
    participantToken: newLinkToken(),
  });
  const rows = input.items.map((item, position) => ({ sheetId, ...item, position }));
  const writes = [];
  // D1 は1文100バインドまで。品目は現在8バインドで、列を少し足しても収まる。
  for (let i = 0; i < rows.length; i += 10) writes.push(db.insert(items).values(rows.slice(i, i + 10)));
  try {
    await db.batch([sheet, ...writes]);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await sheetIdByOrganizerTokenHash(db, organizerTokenHash);
    if (existing === null) throw error;
    if (existing !== sheetId) throw new DifferentSheetInput();
  }
  return { organizerToken };
}
