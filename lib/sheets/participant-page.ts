/**
 * 参加者のページが読むもの。ページ（app/）は DB 層を import せず、この名前の付いた関数だけを呼ぶ（仕様 db の DB5）。
 * 通常の画面（worker/sheet-screen.ts）とサーバー描画が同じ関数を通り、照合から表示データまでを1回で読む。
 */
import { notFound } from "next/navigation";
import { readParticipantKey } from "../access/participant-key.ts";
import { db } from "../db/index.ts";
import { participantViewByToken } from "./queries.ts";

export type { ParticipantPage } from "./queries.ts";

/** 誰として開いたかは、このブラウザの Cookie の値（`key`）で決める。表が無ければ null。 */
export function participantView(token: string, key: string | null) {
  return participantViewByToken(db(), token, key);
}

export async function loadParticipantPage(token: string) {
  return (await participantView(token, await readParticipantKey())) ?? notFound();
}
