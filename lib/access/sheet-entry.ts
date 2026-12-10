/**
 * ページと書き込みの入口で、リンクの値から「どの表を、幹事・参加者のどちらとして開くか」を決める1箇所（docs/architecture.md「同じ判断を1箇所で決める」）。
 * 見つからなければ `notFound()`。無い表と値の違う表を見分けさせない。
 */
import { notFound } from "next/navigation";
import { db } from "../db/index.ts";
import { readParticipantKey } from "./participant-key.ts";
import { findParticipantByKey, findSheetByParticipantToken, type ParticipantRow } from "./participant-lookup.ts";
import { findSheetByOrganizerToken } from "./sheet-lookup.ts";

/** 幹事のページの入口。表の id を返し、無ければ 404。 */
export async function openAsOrganizer(token: string) {
  const sheet = await findSheetByOrganizerToken(db(), token);
  if (sheet === null) notFound();
  return sheet;
}

export interface ParticipantEntry {
  readonly sheetId: string;
  readonly title: string;
  readonly key: string | null;
  /** このブラウザが持つ値で引けた参加者。まだ参加していなければ null。 */
  readonly participant: ParticipantRow | null;
}

/** 参加者のページと引き受けの書き込みの入口。表が無ければ 404。誰として開いたかは、このブラウザが持つ値で決める。 */
export async function openAsParticipant(token: string): Promise<ParticipantEntry> {
  return (await lookupParticipant(token, await readParticipantKey())) ?? notFound();
}

export async function lookupParticipant(token: string, key: string | null): Promise<ParticipantEntry | null> {
  const d = db();
  const sheet = await findSheetByParticipantToken(d, token);
  if (sheet === null) return null;
  const { id: sheetId, title } = sheet;
  return { sheetId, title, key, participant: key === null ? null : await findParticipantByKey(d, sheetId, key) };
}
