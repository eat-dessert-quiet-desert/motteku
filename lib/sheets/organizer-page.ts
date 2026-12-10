/** 幹事用リンクに一致する表と品目をまとめて読む。 */
import { notFound } from "next/navigation";
import { organizerHash } from "../access/sheet-lookup.ts";
import { db } from "../db/index.ts";
import { organizerViewByHash } from "./queries.ts";

export async function organizerView(token: string) {
  const hash = await organizerHash(token);
  return hash === null ? null : organizerViewByHash(db(), hash);
}

export async function loadOrganizerPage(token: string) {
  return (await organizerView(token)) ?? notFound();
}
