import { describe, expect, it } from "vitest";
import { breakingPending } from "./migrate-production.ts";

describe("本番の未適用のうち、旧いコードを壊すもの", () => {
  const ledger = { "0003_drop_x": { rollout: "contract", why: "x の宣言を消した版を先に出した" } } as const;

  it("台帳に載ったものだけを、出し方つきで拾う（台帳の名前は .sql を除いたもの）", () => {
    expect(breakingPending(["0002_a.sql", "0003_drop_x.sql"], ledger)).toEqual([
      "0003_drop_x.sql（contract: x の宣言を消した版を先に出した）",
    ]);
  });

  it("台帳に無ければ何も拾わない", () => {
    expect(breakingPending(["0000_init.sql"], ledger)).toEqual([]);
    expect(breakingPending([], {})).toEqual([]);
  });
});
