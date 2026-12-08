/**
 * 参加者の値（自分の回答だけを直すための値）を、その参加者のブラウザに持たせる1箇所。
 *
 * - HttpOnly の Cookie に置く。画面のスクリプトから読めず、サーバーが最初の描画で「自分の数」を出せる
 * - `Path` を参加用リンクのパスに絞る。ほかの表・トップ・API へは送られず、表ごとに別の値を持てる
 * - `SameSite=Lax`。よそのサイトからの POST には付かない
 * - 手元（http）でも保存できるよう、`Secure` は開発のときだけ外す
 * - 期限はブラウザが受ける上限（400日）。開くたびには延ばさない
 */
import { cookies } from "next/headers";
import { PARTICIPANT_COOKIE } from "./participant-cookie.ts";
import { LINK_TOKEN_PATTERN } from "./link-token.ts";

export async function readParticipantKey(): Promise<string | null> {
  const key = (await cookies()).get(PARTICIPANT_COOKIE)?.value;
  return key && LINK_TOKEN_PATTERN.test(key) ? key : null;
}
