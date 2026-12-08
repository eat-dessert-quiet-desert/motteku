/**
 * 前段。画面のリクエストごとに nonce を作り、CSP をリクエストとレスポンスの両方に載せる（中身は lib/csp/policy.ts）。
 *
 * 認可はここに置かない（docs/architecture.md「入れないと決めた機能」）。幹事か参加者かは lib/access/ が決める。
 * API とビルド成果物は通さない。そこには next.config.ts の固定の CSP が付く（どのパスにも CSP は1本だけ。
 * tests/security-headers.test.ts）。
 */
import { prepareParticipantCookie } from "./lib/access/participant-cookie.ts";
import { type NextRequest, NextResponse } from "next/server";
import { CSP_HEADER, contentSecurityPolicy, newNonce } from "./lib/csp/policy.ts";

export function proxy(request: NextRequest): NextResponse {
  const csp = contentSecurityPolicy({
    nonce: newNonce(),
    creation: request.nextUrl.pathname === "/",
    dev: process.env.NODE_ENV === "development",
  });
  // 送り手が付けてきた CSP のリクエストヘッダを残すと、vinext がそちらの nonce を拾う。こちらの1本だけにする。
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.set(CSP_HEADER, csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP_HEADER, csp);
  prepareParticipantCookie(request, response);
  return response;
}

export const config = {
  // `/api`・`/api/…`・`/_next/static/…` 以外。next.config.ts の固定の CSP はこの補集合に付ける。
  matcher: ["/((?!api(?:/|$)|_next/static/).*)"],
};
