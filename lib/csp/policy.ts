/**
 * 画面の CSP（仕様 auth-security の AS18）。nonce ＋ `'strict-dynamic'` でスクリプトを絞る。
 *
 * - nonce はリクエストごとに `proxy.ts` が作り、リクエストとレスポンスの両方に載せる。vinext はリクエスト側（と proxy の
 *   レスポンス側）の CSP から nonce を読み、自分が出す `<script>` に付ける（`vinext/dist/server/csp.js`）
 * - vinext は `content-security-policy` を `-report-only` より先に読み、nonce の無い方を見つけるとそこで諦める。
 *   画面のパスに `next.config.ts` の固定の CSP を重ねると nonce が1本も付かなくなるので、画面に届く CSP はここの1本だけ
 * - いまは Report-Only。本番の報告を1〜2週間見て、画面から違反が出ないことを確かめてから `ENFORCED` を true にする
 */

/** 止める側（`Content-Security-Policy`）にするか。false の間は報告だけ（`-Report-Only`）。 */
export const ENFORCED = false;

/** 画面に付ける CSP のヘッダ名。`ENFORCED` だけで切り替える。 */
export const CSP_HEADER = ENFORCED ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";

/** 違反の報告の受け口（app/api/csp-report/route.ts）。 */
export const CSP_REPORT_PATH = "/api/csp-report";

/**
 * 指令と値（nonce と開発時の分を除く）。報告の受け口は、ここに載っている指令の報告だけを残す（lib/csp/report.ts）。
 *
 * - `style-src 'unsafe-inline'`: React の `style={…}` は属性になり nonce を付けられない。スタイルでスクリプトは走らない
 * - `worker-src 'self'`: 書かないと `script-src` に落ち、`'strict-dynamic'` の下では `'self'` が無視されて Worker が止まる
 * - `frame-ancestors` は止める側でだけ載せる。Report-Only では無視され、画面ごとにコンソールへ警告が出る。
 *   それまで埋め込みは `X-Frame-Options: DENY`（next.config.ts）が止める
 */
export const DIRECTIVES = {
  "default-src": ["'self'"],
  "script-src": ["'self'", "'strict-dynamic'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:"],
  "font-src": ["'self'"],
  // アクセス解析のビーコン（トップだけ。components/AnalyticsBeacon.tsx）の送り先。
  "connect-src": ["'self'", "https://cloudflareinsights.com"],
  "worker-src": ["'self'"],
  "frame-src": ["'none'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
} as const satisfies Record<string, readonly string[]>;

export type Directive = keyof typeof DIRECTIVES;

/** nonce の値。128 ビットの乱数を base64 にしたもの（HTML でエスケープの要る文字を含まない）。 */
export function newNonce(): string {
  let bin = "";
  for (const b of crypto.getRandomValues(new Uint8Array(16))) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * CSP の文字列。`dev` は vite の開発サーバー（`'unsafe-eval'` を足す。React の開発版がスタックの復元に eval を使う）。
 * 報告は `report-uri` だけにする。`report-to` を足すと Chrome は `report-uri` を使わず、Reporting API は送信を溜めて
 * 遅らせるので、届かないのを「違反ゼロ」と読み違える。
 */
export function contentSecurityPolicy({
  nonce,
  dev,
  creation = false,
}: {
  nonce: string;
  dev: boolean;
  creation?: boolean;
}): string {
  const parts = Object.entries(DIRECTIVES)
    .filter(([name]) => ENFORCED || name !== "frame-ancestors")
    .map(([name, values]) => {
      if (creation && name === "frame-src") return "frame-src https://challenges.cloudflare.com";
      const extra = name === "script-src" ? [`'nonce-${nonce}'`, ...(dev ? ["'unsafe-eval'"] : [])] : [];
      return [name, ...values, ...extra].join(" ");
    });
  return [...parts, `report-uri ${CSP_REPORT_PATH}`].join("; ");
}

/**
 * CSP の文字列から nonce を取り出す。無ければ null。vinext が付けない `<script>`（アクセス解析のビーコン）に
 * 同じ nonce を付けるため。リクエストから読むのは lib/csp/request-nonce.ts。
 */
export function nonceOf(csp: string): string | null {
  return /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1] ?? null;
}
