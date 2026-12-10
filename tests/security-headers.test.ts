/**
 * どのパスにどのヘッダが付くかを固定する（next.config.ts の `headers()`。仕様 auth-security の AS18）。
 *
 * パスへの当て方は vinext 自身の照合（`matchHeaders`・proxy の `matchesMiddleware`）に任せ、ここで正規表現を書き直さない。
 * 画面の CSP は proxy.ts が付けるので、CSP だけは「proxy が通るか」と合わせて1本かを見る。
 * 見本のパスは app/ のページとルートから作るので、画面を足すと自動で見本に入る。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import viteConfig from "../vite.config.ts";
import cloudflareConfig from "../cloudflare.config.ts";
import { matchHeaders } from "vinext/config/config-matchers";
import { describe, expect, it, vi } from "vitest";
import { matchesMiddleware } from "../node_modules/vinext/dist/server/middleware-matcher.js";
import nextConfig from "../next.config.ts";
import { appUrlOf, sourceFiles } from "../lib/testing/sources.ts";

vi.mock("next/server", () => import("vinext/shims/server"));
const { config: proxyConfig } = await import("../proxy.ts");

/** 動的な区画に入れる値。幹事用・参加用リンクの値と同じ形（base64url の22文字）。 */
const SAMPLE_TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";

/** app/ のページとルートの URL（`[token]` は見本の値で埋める）。 */
function appPaths(): string[] {
  return sourceFiles({ roots: ["app"] })
    .filter((rel) => /\/(page\.tsx|route\.ts)$/.test(rel))
    .map((rel) => appUrlOf(rel, SAMPLE_TOKEN));
}

/** ページとルートに加え、app/ に無いもの（まだ作っていない参加者のページ・存在しないパス・メタデータのルート）。 */
const PATHS = [...new Set([...appPaths(), `/s/${SAMPLE_TOKEN}`, "/no-such-page", "/robots.txt", "/sitemap.xml"])];
const PAGES_EXCEPT_TOP = PATHS.filter((p) => p !== "/");
const STATIC_ASSET = "/_next/static/chunks/app.js";

const SECURITY = {
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};
const FIXED_CSP = {
  "content-security-policy":
    "default-src 'none'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
};
const NO_STORE = { "cache-control": "no-store, must-revalidate" };
const NOINDEX = { "x-robots-tag": "noindex, nofollow" };

if (!nextConfig.headers) throw new Error("next.config.ts に headers() が無い");
/** vinext の照合に渡す形。条件つき（`has`・`missing`）の規則は、パスの見本だけでは確かめられないので落とす。 */
const rules = (await nextConfig.headers()).map(({ source, headers, has, missing }) => {
  if (has ?? missing) throw new Error(`${source}: 条件つきの規則は、条件ごとの見本をこのテストに足してから使う`);
  return { source, headers };
});

/** パスに当たるヘッダ（名前は小文字）。同じ名前が2本当たれば値を並べて返す。 */
function headersFor(pathname: string): Record<string, string | string[]> {
  const ctx = { headers: new Headers(), cookies: {}, query: new URLSearchParams(), host: "localhost" };
  const out: Record<string, string | string[]> = {};
  for (const { key, value } of matchHeaders(pathname, rules, ctx)) {
    const name = key.toLowerCase();
    const prev = out[name];
    out[name] = prev === undefined ? value : [prev, value].flat();
  }
  return out;
}

describe("セキュリティヘッダ", () => {
  it("見本のパスが空振りしていない（幹事のページと API を含む）", () => {
    expect(PATHS).toContain("/api/csp-report");
    expect(PATHS).toContain("/");
    expect(PATHS).toContain(`/o/${SAMPLE_TOKEN}`);
    expect(PATHS.some((p) => p.startsWith("/api/"))).toBe(true);
  });

  it.each(PATHS)("%s にセキュリティヘッダと no-store が付き、同じ名前は1本だけ", (path) => {
    const headers = headersFor(path);
    // CSP は後の規則が丸ごと置き換え、X-Frame-Options は2本付くと矛盾してブロックされる。名前ごとに規則を1本にする。
    const doubled = Object.keys(headers).filter((name) => Array.isArray(headers[name]));
    expect(doubled, "next.config.ts の headers() で、この名前を付ける規則を1本にまとめる").toEqual([]);
    expect(headers).toMatchObject({ ...SECURITY, ...NO_STORE });
  });

  it.each(PAGES_EXCEPT_TOP)("%s は検索に載せない", (path) => {
    expect(headersFor(path)).toMatchObject(NOINDEX);
  });

  it.each(["/favicon.ico", "/apple-icon.png"])("%s は検索結果のアイコンとして取得できる", (path) => {
    expect(headersFor(path)).not.toHaveProperty("x-robots-tag");
  });

  it("トップは noindex を付けない（検索に載せるのはトップだけ。app/robots.ts・app/sitemap.ts）", () => {
    expect(headersFor("/")).not.toHaveProperty("x-robots-tag");
  });

  it.each([...PATHS, "/api", STATIC_ASSET])("%s に届く CSP は1本だけ（proxy か next.config.ts のどちらか）", (path) => {
    const byProxy = matchesMiddleware(path, proxyConfig.matcher);
    const fixed = headersFor(path)["content-security-policy"];
    // 画面に固定の CSP を重ねると、vinext が nonce の無い方を読んで nonce を1本も付けない（lib/csp/policy.ts）。
    expect({ byProxy, fixed }, "proxy.ts の matcher と next.config.ts の固定の CSP の source を補集合にする").toEqual(
      path === "/api" || path.startsWith("/api/") || path === STATIC_ASSET
        ? { byProxy: false, fixed: FIXED_CSP["content-security-policy"] }
        : { byProxy: true, fixed: undefined },
    );
  });

  it("クライアントビルドが Static Assets にファビコンとパスごとのヘッダーを書き出す", async () => {
    const built = await build({
      configFile: false,
      publicDir: false,
      logLevel: "silent",
      plugins: viteConfig.plugins?.filter((p) => p && "name" in p && p.name === "static-asset-headers") ?? [],
      build: {
        write: false,
        assetsDir: "_next/static",
        rolldownOptions: { input: fileURLToPath(new URL("../lib/time.ts", import.meta.url)) },
      },
    });
    if (!("output" in built)) throw new Error("クライアントビルドの出力が無い");
    const asset = built.output.find((o) => o.fileName === "_headers");
    if (asset?.type !== "asset") throw new Error("配信用 _headers が無い");
    const blocks = Object.fromEntries(
      String(asset.source)
        .trim()
        .split(/\n\s*\n/)
        .map((block) => {
          const [path = "", ...lines] = block.split("\n");
          return [path, lines.map((line) => line.trim().toLowerCase()).sort()] as const;
        }),
    );
    const shared = { ...SECURITY, ...FIXED_CSP };
    for (const [path, expected] of Object.entries({
      "/_next/static/*": { ...shared, ...NOINDEX, "cache-control": "public, max-age=31536000, immutable" },
      "/favicon.ico": { ...shared, ...NO_STORE },
    })) {
      expect(blocks[path], path).toEqual(
        Object.entries(expected)
          .map(([key, value]) => `${key}: ${value}`.toLowerCase())
          .sort(),
      );
    }
    const icon = built.output.find((o) => o.fileName === "favicon.ico");
    if (icon?.type !== "asset") throw new Error("Static Assets にファビコンが無い");
    expect(Buffer.from(icon.source)).toEqual(readFileSync(new URL("../app/favicon.ico", import.meta.url)));
    const assets = cloudflareConfig({ mode: "local", isPreview: false }).worker.assets;
    expect(assets?.runWorkerFirst).toContain("!/favicon.ico");
  });

  it("ビルド成果物は no-store にしない（ファイル名にハッシュが入り、長く置いてよい）", () => {
    expect(headersFor(STATIC_ASSET)).toMatchObject(SECURITY);
    expect(headersFor(STATIC_ASSET)).not.toHaveProperty("cache-control");
  });
});
