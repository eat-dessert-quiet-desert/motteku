/** Siteverify がこの作成画面に発行したトークンだけを通す。トークン・秘密・応答は記録しない。 */
export const CREATE_CHALLENGE_ACTION = "create-sheet";

export async function verifyCreationToken(
  token: FormDataEntryValue | null,
  secret: string,
  hostname: string,
): Promise<boolean> {
  if (!secret || typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const result: unknown = await response.json();
    return (
      typeof result === "object" &&
      result !== null &&
      "success" in result &&
      result.success === true &&
      "action" in result &&
      result.action === CREATE_CHALLENGE_ACTION &&
      "hostname" in result &&
      result.hostname === hostname
    );
  } catch {
    return false;
  }
}
