/**
 * 画面の URL を作る1箇所（仕様 new-project の NP17 の読み替え）。
 *
 * vinext の `typedRoutes` は `PageProps` / `LayoutProps` を作るが、`Link` の href の型は作らない（docs/architecture.md）。
 * そこで型の代わりに、href を組み立てるのをここの関数だけにする。ページを改名・移動したら、ここと app/ の置き場を一緒に直す。
 * ここ以外で `/` で始まる文字列を `href` / `redirect()` に渡すと lint が落とす（lib/eslint/restricted-syntax.ts の RAW_HREF）。
 */

export function homePath(): string {
  return "/";
}

/** 幹事のページ（app/(sheets)/o/[token]）。値は人に渡さない鍵。 */
export function organizerPath(token: string): string {
  return `/o/${encodeURIComponent(token)}`;
}

/** 参加者のページ（app/(sheets)/s/[token]）。配るリンク。参加者の値の Cookie もこのパスに絞る（lib/access/participant-key.ts）。 */
export function participantPath(token: string): string {
  return `/s/${encodeURIComponent(token)}`;
}

/** 配るときの絶対 URL。`origin` はいま開いているページのもの（ブラウザの `location.origin`）。 */
export function absoluteUrl(origin: string, path: string): string {
  return new URL(path, origin).toString();
}

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Host と `x-forwarded-proto` から起点（`https://<host>`）を作る。プロトコルが無い・知らない値なら、
 * 手元（ループバック）は http、ほかは https。リクエストから読むのは lib/access/request-origin.ts。
 */
export function originOf(host: string, forwardedProto: string | null): string {
  const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : null;
  return `${proto ?? (LOOPBACK.test(host) ? "http" : "https")}://${host}`;
}
