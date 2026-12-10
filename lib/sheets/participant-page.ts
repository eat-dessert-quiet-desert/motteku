/** 通常の参加画面とサーバー描画で、リンクの照合から表示データの取得までを共用する。 */
import { notFound } from "next/navigation";
import { readParticipantKey } from "../access/participant-key.ts";
import { db } from "../db/index.ts";
import { participantViewByToken } from "./queries.ts";

export type { ParticipantPage } from "./queries.ts";

export async function loadParticipantPage(token: string) {
  return (await participantViewByToken(db().$client, token, await readParticipantKey())) ?? notFound();
}
