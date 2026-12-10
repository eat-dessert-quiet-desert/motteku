/** 参加者のセッションから照合し、表が見つからなければ 404 を返す。 */
import { notFound } from "next/navigation";
import { db } from "../db/index.ts";
import { readParticipantKey } from "./participant-key.ts";
import { findSheetByParticipantToken } from "./participant-lookup.ts";

/** 参加者のページと引き受けの書き込みの入口。表が無ければ 404。誰として開いたかは、このブラウザが持つ値で決める。 */
export async function openAsParticipant(token: string) {
  return (await findSheetByParticipantToken(db(), token, await readParticipantKey())) ?? notFound();
}
