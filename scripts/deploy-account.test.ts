import { describe, expect, it } from "vitest";
import { judgeAccountId } from "./deploy-account.ts";

describe("デプロイ先のアカウント ID の判定", () => {
  it("32桁の16進なら通す（前後の空白は無視する）", () => {
    expect(judgeAccountId("0123456789abcdef".repeat(2))).toBeNull();
    expect(judgeAccountId(` ${"0123456789abcdef".repeat(2)}\n`)).toBeNull();
  });

  it("無い・空・形が違えば止める", () => {
    expect(judgeAccountId(undefined)).toContain("が無い");
    expect(judgeAccountId("  ")).toContain("が無い");
    expect(judgeAccountId("<アカウント ID>")).toContain("32桁の16進でない");
    expect(judgeAccountId("0123456789ABCDEF".repeat(2))).toContain("32桁の16進でない");
    expect(judgeAccountId("0123456789abcdef")).toContain("32桁の16進でない");
  });
});
