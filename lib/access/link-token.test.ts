import { describe, expect, it } from "vitest";
import { hashLinkToken, LINK_TOKEN_PATTERN, newLinkToken } from "./link-token.ts";

describe("リンクの値", () => {
  it("URL にそのまま載る22文字で、毎回違う", () => {
    const tokens = Array.from({ length: 200 }, newLinkToken);
    for (const t of tokens) expect(t).toMatch(LINK_TOKEN_PATTERN);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it("ハッシュは SHA-256 の16進で、同じ値なら同じ", async () => {
    expect(await hashLinkToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const t = newLinkToken();
    expect(await hashLinkToken(t)).toBe(await hashLinkToken(t));
  });
});
