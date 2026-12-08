/**
 * Cloudflare Web Analytics のビーコン（#20）。Cookie を使わず、訪問の数と Core Web Vitals を集める。
 *
 * 置いてよいのはトップ（app/(site)/layout.tsx）だけ（tests/share-preview.test.ts）。ビーコンは送るときの
 * `location.pathname` を読むので、表のページ（パスに共有リンクの値が入る）と同じ文書に載せない。
 * `spa: false` で、履歴の書き換えを新しいページとして数えさせない。token が空（手元・未設定の本番）なら何も出さない。
 * 画面の CSP は nonce ＋ `'strict-dynamic'` なので、リクエストの nonce（lib/csp/request-nonce.ts）を付ける。
 * 送り先は CSP の `connect-src` に載せてある（lib/csp/policy.ts）。
 */
export function AnalyticsBeacon({ token, nonce }: { token: string; nonce: string }) {
  if (token === "") return null;
  return (
    <script
      defer
      nonce={nonce}
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon={JSON.stringify({ token, spa: false })}
    />
  );
}
