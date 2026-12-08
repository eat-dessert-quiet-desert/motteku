/**
 * いまのリクエストの CSP の nonce（proxy.ts がリクエストのヘッダに載せたもの）。無ければ空文字。
 * vinext が出す `<script>` には vinext が付ける。自分で書く `<script>`（アクセス解析のビーコン）はこれを付ける。
 */
import { headers } from "next/headers";
import { CSP_HEADER, nonceOf } from "./policy.ts";

export async function requestNonce(): Promise<string> {
  const csp = (await headers()).get(CSP_HEADER);
  return csp === null ? "" : (nonceOf(csp) ?? "");
}
