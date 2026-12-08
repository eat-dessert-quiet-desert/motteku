import type { NextConfig } from "next";

/**
 * 全経路に付けるセキュリティヘッダ（仕様 auth-security の AS18）。
 *
 * - `Referrer-Policy: no-referrer` … 幹事用リンクの値は URL のパスに入っている。外へのリンクを踏んでも送らない。
 *   vinext も Server Action の照合も Referer を読まないので、送らなくて困るものが無い
 * - HSTS の `preload` は付けない。登録できるのは apex のドメインだけで、置き場のドメインは #19 で決める
 * - `Permissions-Policy` は使わない機能だけ止める。共有（`navigator.share`）とコピーは使うので既定のまま
 * - CSP はここで画面のパスに付けない。画面の CSP（nonce ＋ `'strict-dynamic'`）は proxy.ts がリクエストごとに付け、
 *   ここの固定の CSP を重ねると vinext が nonce を拾えなくなる（lib/csp/policy.ts）。ここの CSP は proxy を通らない
 *   パス（API・ビルド成果物）にだけ付ける。どのパスにも CSP が1本だけ付くことは tests/security-headers.test.ts が見る
 */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** proxy を通らないパスの CSP。描画しないので、表示を壊さない指令と、スクリプトを一切許さない指令だけ。 */
const FIXED_CSP = {
  key: "Content-Security-Policy",
  value: "default-src 'none'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
};

const nextConfig: NextConfig = {
  // vinext では PageProps / LayoutProps の型（`vinext typegen`）だけが効き、Link の href の型は作られない。
  // href は lib/href.ts の関数だけで作る（docs/architecture.md「vinext が対応していないもの」）。
  typedRoutes: true,
  // ヘッダの名前ごとに、当たる規則を1本にする（同じ名前が2本付くと、CSP は後の規則が丸ごと置き換え、
  // X-Frame-Options は矛盾してブロックされる）。どのパスに何が付くかは tests/security-headers.test.ts が固定する。
  // vinext はページ自身の Cache-Control もここの値で上書きする（ページの応答で効かない Next.js と違う）。
  headers: () =>
    Promise.resolve([
      { source: "/:path*", headers: SECURITY_HEADERS },
      // proxy.ts の matcher の補集合（`/api`・`/api/…`・`/_next/static/…`）。
      { source: "/(api(?:/.*)?|_next/static/.*)", headers: [FIXED_CSP] },
      {
        // 表のページを共有キャッシュにも戻る／進むの復元にも残さない。ビルド成果物（ファイル名にハッシュ入り）だけ外す。
        source: "/((?!_next/static/).*)",
        headers: [{ key: "Cache-Control", value: "no-store, must-revalidate" }],
      },
      {
        // 表のページ（幹事用・参加用）と API を検索に載せない。載せるのはトップだけ（app/robots.ts・app/sitemap.ts）。
        source: "/:path+",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ]),
};

export default nextConfig;
