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
import { participantPath } from "../href.ts";

const COOKIE_NAME = "participant";
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** この表のページへ送られてきた参加者の値。無ければ null。形の検査は引く側（participant-lookup.ts）が行う。 */
export async function readParticipantKey(): Promise<string | null> {
  return (await cookies()).get(COOKIE_NAME)?.value ?? null;
}

/** 参加した直後に1回だけ呼ぶ。`token` は参加用リンクの値。 */
export async function rememberParticipantKey(token: string, key: string): Promise<void> {
  (await cookies()).set(COOKIE_NAME, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    path: participantPath(token),
    maxAge: MAX_AGE_SECONDS,
  });
}
