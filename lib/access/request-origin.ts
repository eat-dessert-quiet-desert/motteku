/**
 * いま受けているリクエストの起点（`https://<host>`）。og:image・sitemap・robots の絶対 URL に使う（#20）。
 *
 * 置き場のドメインを設定に持たず、Host から作る。ドメインが決まる前（workers.dev）でも、独自ドメインに移った後でも
 * 書き換えが要らず、workers.dev のサブドメイン（アカウントを特定できる値）をコミットしない。
 * Workers では Cloudflare が Host で振り分けるので、他人のドメインの Host のまま届くことは無い。
 */
import { headers } from "next/headers";
import { originOf } from "../href.ts";

export async function requestOrigin(): Promise<URL> {
  const h = await headers();
  const host = h.get("host");
  if (host === null || host === "") throw new Error("Host が無いリクエスト");
  return new URL(originOf(host, h.get("x-forwarded-proto")));
}
