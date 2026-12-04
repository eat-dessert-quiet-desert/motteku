import { describe, expect, it } from "vitest";
import { judge } from "./migrate-local.ts";

describe("手元の D1 へ当てた結果の判定", () => {
  it("当て終わって未適用が無ければ通す（今回 0 件でも、前に当てていれば通す）", () => {
    expect(judge(["0000_init.sql"], [{ name: "0000_init.sql", status: "✅" }], [])).toBeNull();
    expect(judge(["0000_init.sql"], [], [])).toBeNull();
  });

  it("ファイルが無い・当てられなかった・未適用が残ったら止める", () => {
    expect(judge([], [], [])).toContain(".sql が1つも無い");
    expect(judge(["0000_init.sql"], [{ name: "0000_init.sql", status: "❌" }], [])).toContain("0000_init.sql");
    expect(judge(["0000_init.sql"], [], [{ name: "0000_init.sql" }])).toContain("未適用が 1 件");
  });
});
