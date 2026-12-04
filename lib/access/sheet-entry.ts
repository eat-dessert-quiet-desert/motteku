/**
 * ページの入口で、リンクの値から「どの表を、幹事として開くか」を決める1箇所（docs/architecture.md「同じ判断を1箇所で決める」）。
 * 見つからなければ `notFound()`。無い表と値の違う表を見分けさせない。
 */
import { notFound } from "next/navigation";
import { db } from "../db/index.ts";
import { findSheetIdByOrganizerToken } from "./sheet-lookup.ts";

/** 幹事のページの入口。表の id を返し、無ければ 404。 */
export async function openAsOrganizer(token: string): Promise<string> {
  const id = await findSheetIdByOrganizerToken(db(), token);
  if (id === null) notFound();
  return id;
}
