import { text, sqliteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { checkOf } from "./values.ts";

const t = sqliteTable("t", { kind: text("kind").notNull() });

describe("checkOf", () => {
  it("許可値から CHECK 制約を作る", () => {
    expect(checkOf("t_kind", t.kind, ["food", "drink"]).name).toBe("t_kind");
  });

  it("SQL に埋め込めない文字・空の許可値を弾く", () => {
    expect(() => checkOf("t_kind", t.kind, ["a'); drop table t; --"])).toThrow("使えない文字");
    expect(() => checkOf("t_kind", t.kind, [])).toThrow("許可値が空");
  });
});
