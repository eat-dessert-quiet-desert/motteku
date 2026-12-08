import { describe, expect, it } from "vitest";
import { getScriptNonceFromHeader } from "../../node_modules/vinext/dist/server/csp.js";
import { CSP_HEADER, CSP_REPORT_PATH, ENFORCED, contentSecurityPolicy, newNonce, nonceOf } from "./policy.ts";

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(";").map((d) => {
      const [name = "", ...values] = d.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe("画面の CSP", () => {
  const nonce = newNonce();
  const prod = directives(contentSecurityPolicy({ nonce, dev: false }));

  it("スクリプトは nonce と 'strict-dynamic' で絞り、本番では eval を許さない", () => {
    expect(prod.get("script-src")).toEqual(["'self'", "'strict-dynamic'", `'nonce-${nonce}'`]);
  });

  it("vinext が方針の文字列から nonce を読める", () => {
    expect(getScriptNonceFromHeader(contentSecurityPolicy({ nonce, dev: false }))).toBe(nonce);
  });

  it("方針の文字列から nonce を取り出せる（vinext が付けない <script> に付ける）", () => {
    expect(nonceOf(contentSecurityPolicy({ nonce, dev: false }))).toBe(nonce);
    expect(nonceOf(contentSecurityPolicy({ nonce, dev: true }))).toBe(nonce);
    expect(nonceOf("default-src 'self'")).toBeNull();
  });

  it("アクセス解析のビーコンの送り先だけを外へ許す", () => {
    expect(prod.get("connect-src")).toEqual(["'self'", "https://cloudflareinsights.com"]);
  });

  it("開発サーバーだけ 'unsafe-eval' を足す", () => {
    expect(directives(contentSecurityPolicy({ nonce, dev: true })).get("script-src")).toContain("'unsafe-eval'");
  });

  it("worker-src を明示する（'strict-dynamic' の下で script-src に落ちると Worker が止まる）", () => {
    expect(prod.get("worker-src")).toEqual(["'self'"]);
  });

  it("報告は report-uri だけ（report-to を足すと Chrome が report-uri を使わない）", () => {
    expect(prod.get("report-uri")).toEqual([CSP_REPORT_PATH]);
    expect(prod.has("report-to")).toBe(false);
  });

  it("ヘッダ名と frame-ancestors は ENFORCED だけで切り替わる（Report-Only では frame-ancestors が無視され警告が出る）", () => {
    expect(CSP_HEADER).toBe(ENFORCED ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only");
    expect(prod.has("frame-ancestors")).toBe(ENFORCED);
  });

  it("nonce は毎回変わり、HTML でエスケープの要る文字を含まない", () => {
    const values = Array.from({ length: 50 }, newNonce);
    expect(new Set(values).size).toBe(values.length);
    for (const v of values) expect(v).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
