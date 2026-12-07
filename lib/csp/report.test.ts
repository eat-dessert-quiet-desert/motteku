import { describe, expect, it } from "vitest";
import { sourceFiles } from "../testing/sources.ts";
import { EXTERNAL, MAX_REPORTS, OTHER, readCspViolations, routeShape } from "./report.ts";

const ORIGIN = "https://motteku.example";
const TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";

/** `report-uri` の形の本文。 */
function legacy(fields: Record<string, unknown>) {
  return {
    "csp-report": {
      "document-uri": `${ORIGIN}/o/${TOKEN}?x=1`,
      "effective-directive": "script-src-elem",
      "violated-directive": "script-src-elem",
      "blocked-uri": "https://evil.example/x.js?q=secret",
      "source-file": `${ORIGIN}/_next/static/chunks/app-abc123.js`,
      "line-number": 12,
      ...fields,
    },
  };
}

describe("違反の報告の読み取り", () => {
  it("report-uri の形: 画面は経路の形、ブロック先はオリジンだけ、違反元はパスと行番号", () => {
    expect(readCspViolations(legacy({}), ORIGIN)).toEqual([
      {
        directive: "script-src-elem",
        blocked: "https://evil.example",
        page: "/o/[token]",
        source: "/_next/static/chunks/app-abc123.js:12",
      },
    ]);
  });

  it("Reporting API の形も読み、csp-violation 以外と上限を超えた分は捨てる", () => {
    const one = {
      type: "csp-violation",
      body: { documentURL: `${ORIGIN}/`, effectiveDirective: "script-src-elem", blockedURL: "inline" },
    };
    const body = [{ type: "deprecation", body: {} }, ...Array.from({ length: MAX_REPORTS + 5 }, () => one)];
    const got = readCspViolations(body, ORIGIN);
    expect(got).toHaveLength(MAX_REPORTS - 1);
    expect(got[0]).toEqual({ directive: "script-src-elem", blocked: "inline", page: "/", source: "" });
  });

  it("違反元が画面そのもの（インラインのスクリプト）のときも、パスにリンクの値を残さない", () => {
    const got = readCspViolations(legacy({ "source-file": `${ORIGIN}/s/${TOKEN}`, "blocked-uri": "inline" }), ORIGIN);
    expect(got[0]?.source).toBe("/s/[token]:12");
    expect(JSON.stringify(got)).not.toContain(TOKEN);
  });

  it("自オリジンでない画面・違反元は残さない", () => {
    const got = readCspViolations(
      legacy({ "document-uri": `https://other.example/o/${TOKEN}`, "source-file": "https://other.example/a.js" }),
      ORIGIN,
    );
    expect(got[0]).toMatchObject({ page: EXTERNAL, source: "" });
  });

  it("方針に無い指令は報告ごと捨てる。violated-directive は先頭の語だけ見る", () => {
    expect(readCspViolations(legacy({ "effective-directive": "<script>" }), ORIGIN)).toEqual([]);
    expect(
      readCspViolations(legacy({ "effective-directive": "", "violated-directive": "img-src 'self' data:" }), ORIGIN)[0]
        ?.directive,
    ).toBe("img-src");
  });

  it("拡張機能から出た違反は捨てる", () => {
    expect(readCspViolations(legacy({ "blocked-uri": "chrome-extension://abc/x.js" }), ORIGIN)).toEqual([]);
    expect(readCspViolations(legacy({ "source-file": "moz-extension://abc/x.js" }), ORIGIN)).toEqual([]);
    expect(readCspViolations(legacy({ "source-file": "webkit-masked-url://hidden/" }), ORIGIN)).toEqual([]);
  });

  it("ブロック先は決まった語・data・blob・オリジン以外を other にする", () => {
    const blocked = (v: unknown) => readCspViolations(legacy({ "blocked-uri": v }), ORIGIN)[0]?.blocked;
    expect(blocked("eval")).toBe("eval");
    expect(blocked("data:image/png;base64,AAAA")).toBe("data");
    expect(blocked(`blob:${ORIGIN}/abc`)).toBe("blob");
    expect(blocked("javascript:alert(1)")).toBe(OTHER);
    expect(blocked("<img src=x>")).toBe(OTHER);
    expect(blocked(42)).toBe(OTHER);
    expect(blocked(`https://${"a".repeat(250)}.${"b".repeat(60)}.example/`)).toBe(OTHER);
  });

  it("壊れた本文・知らない形は何も残さない", () => {
    for (const body of [undefined, null, "x", 1, {}, { "csp-report": "x" }, [1, "x", null]]) {
      expect(readCspViolations(body, ORIGIN)).toEqual([]);
    }
  });

  it("行番号は正の整数だけ", () => {
    expect(readCspViolations(legacy({ "line-number": "12" }), ORIGIN)[0]?.source).toBe(
      "/_next/static/chunks/app-abc123.js",
    );
  });
});

describe("経路の形", () => {
  /** app/ のページの URL（`[token]` は見本の値で埋める）。 */
  const pages = sourceFiles({ roots: ["app"] })
    .filter((rel) => rel.endsWith("/page.tsx"))
    .map((rel) => (rel.replace(/^app/, "").replace(/\/page\.tsx$/, "") || "/").replace(/\[[^\]/]+\]/g, TOKEN));

  it("見本が空振りしていない", () => {
    expect(pages).toContain("/");
    expect(pages).toContain(`/o/${TOKEN}`);
  });

  it.each(pages)("%s は経路の形に当たる（ページを足したら lib/csp/report.ts の ROUTES に足す）", (path) => {
    const shape = routeShape(path);
    expect(shape).not.toBe(OTHER);
    expect(shape).not.toContain(TOKEN);
  });

  it("知らないパスは other、ビルド成果物はそのまま", () => {
    expect(routeShape("/secret/abc")).toBe(OTHER);
    expect(routeShape("/o/a/b")).toBe(OTHER);
    expect(routeShape("/_next/static/chunks/a-1.js")).toBe("/_next/static/chunks/a-1.js");
    expect(routeShape("/_next/static/<x>")).toBe(OTHER);
  });
});
