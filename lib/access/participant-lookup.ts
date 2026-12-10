/**
 * 参加用リンクと Cookie の値の形を、DB に問い合わせる前に検査する。表示（lib/sheets/queries.ts）と回答（lib/sheets/submissions.ts）が共用する。
 * 形の合わない Cookie は未参加として扱い、DB には鍵のハッシュだけを渡す。
 */
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";

export async function participantCredentials(token: string, key: string | null) {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  const keyHash = key && LINK_TOKEN_PATTERN.test(key) ? await hashLinkToken(key) : null;
  return { token, keyHash };
}
