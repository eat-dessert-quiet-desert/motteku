/**
 * 推測できない値（幹事用リンク・参加用リンク・参加者が自分の回答を直すための値）を作り、保存用にハッシュする。
 *
 * - 128 ビットの乱数（`crypto.getRandomValues`）を URL にそのまま載る base64url（22文字）にする
 * - DB には幹事用と参加者の値を SHA-256 で持つ（lib/db/schema.ts）。乱数が十分長いので、塩も遅いハッシュも要らない
 */

const TOKEN_BYTES = 16;

/** リンクの値の形（base64url の22文字）。入口で形の合わない値を DB に問い合わせる前に弾くために使う。 */
export const LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function newLinkToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
}

/** 保存と照合に使うハッシュ（16進の64文字）。 */
export async function hashLinkToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** フォームの乱数から用途を分けた幹事用リンクを得る。再送でも同じ値、逆向きには導けない。 */
export async function organizerTokenFromIntent(intent: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("organizer:" + intent));
  return base64url(new Uint8Array(hash, 0, TOKEN_BYTES));
}
