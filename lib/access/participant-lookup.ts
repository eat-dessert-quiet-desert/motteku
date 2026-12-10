/** 表示と回答で同じ形式の参加用リンクと Cookie を受け付ける。無効な Cookie は未参加として扱う。 */
import { hashLinkToken, LINK_TOKEN_PATTERN } from "./link-token.ts";

export async function participantCredentials(token: string, key: string | null) {
  if (!LINK_TOKEN_PATTERN.test(token)) return null;
  const keyHash = key && LINK_TOKEN_PATTERN.test(key) ? await hashLinkToken(key) : null;
  return { token, keyHash };
}
