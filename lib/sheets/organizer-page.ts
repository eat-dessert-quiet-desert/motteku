/**
 * 幹事のページが読むもの。ページ（app/）は DB 層を import せず、この名前の付いた関数だけを呼ぶ（仕様 db の DB5）。
 * どの表を幹事として開くかは入口（lib/access/sheet-entry.ts）が決め、ここは読むだけ。
 */
import { openAsOrganizer } from "../access/sheet-entry.ts";
import { db } from "../db/index.ts";
import { itemRows, type OrganizerView } from "./queries.ts";

export async function loadOrganizerPage(token: string): Promise<OrganizerView> {
  const { id, title, participantToken } = await openAsOrganizer(token);
  return { title, participantToken, items: await itemRows(db(), id, null) };
}
