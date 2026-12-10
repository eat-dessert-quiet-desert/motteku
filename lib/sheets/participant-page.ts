/**
 * 参加者のページが読むもの。ページ（app/）は DB 層を import せず、この名前の付いた関数だけを呼ぶ（仕様 db の DB5）。
 * どの表を誰として開くかは入口（lib/access/sheet-entry.ts）が決め、ここは読むだけ。
 */
import { openAsParticipant } from "../access/sheet-entry.ts";
import { db } from "../db/index.ts";
import { itemRows, type ParticipantView } from "./queries.ts";

export interface ParticipantPage extends ParticipantView {
  /** 参加していれば自分の表示名。まだなら null。 */
  readonly displayName: string | null;
}

export async function loadParticipantPage(token: string): Promise<ParticipantPage> {
  return participantView(await openAsParticipant(token));
}

export async function participantView({ sheetId, title, participant }: Awaited<ReturnType<typeof openAsParticipant>>) {
  return {
    title,
    items: await itemRows(db(), sheetId, participant?.id ?? null),
    displayName: participant?.displayName ?? null,
  };
}
