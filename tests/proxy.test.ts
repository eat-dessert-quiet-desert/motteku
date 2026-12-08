/**
 * proxy.ts が画面のリクエストごとに nonce を作り、CSP をリクエストとレスポンスの両方に載せること。
 * vitest は vite.config.ts（vinext のプラグイン）を読まないので、`next/server` は vinext の実装に差し替える。
 */
import { describe, expect, it, vi } from "vitest";
import { getScriptNonceFromHeaderSources } from "../node_modules/vinext/dist/server/csp.js";
import { CSP_HEADER } from "../lib/csp/policy.ts";

vi.mock("next/server", () => import("vinext/shims/server"));
const { proxy } = await import("../proxy.ts");

/** vinext が proxy の応答から読むリクエストヘッダの上書き（`NextResponse.next({ request })`）。 */
function overriddenRequestHeader(response: Response, name: string): string | null {
  return response.headers.get(`x-middleware-request-${name}`);
}

describe("proxy", () => {
  it("CSP をレスポンスとリクエストの両方に同じ値で載せ、vinext がそこから nonce を読める", () => {
    const res = proxy(new Request("https://example.com/o/AAAAAAAAAAAAAAAAAAAAAA"));
    const csp = res.headers.get(CSP_HEADER);
    expect(csp).toMatch(/'nonce-[A-Za-z0-9+/=]{20,}'/);
    expect(overriddenRequestHeader(res, CSP_HEADER.toLowerCase())).toBe(csp);
    expect(getScriptNonceFromHeaderSources(res.headers)).toBe(/'nonce-([^']+)'/.exec(csp ?? "")?.[1]);
  });

  it("nonce はリクエストごとに変わる", () => {
    const a = proxy(new Request("https://example.com/")).headers.get(CSP_HEADER);
    const b = proxy(new Request("https://example.com/")).headers.get(CSP_HEADER);
    expect(a).not.toBe(b);
  });

  it("送り手が付けてきた CSP のリクエストヘッダは残さない（vinext がそちらの nonce を拾わない）", () => {
    const req = new Request("https://example.com/", {
      headers: { "content-security-policy": "script-src 'nonce-attacker'" },
    });
    const res = proxy(req);
    expect(overriddenRequestHeader(res, "content-security-policy")).toBeNull();
    expect(res.headers.get(CSP_HEADER)).not.toContain("attacker");
  });
});
