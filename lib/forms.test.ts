import { describe, expect, it } from "vitest";
import {
  getRowCount,
  getStr,
  getStrOrNull,
  MAX_FORM_ROWS,
  parseFormDate,
  parseFormDateOnly,
  TEXT_LIMITS,
} from "./forms.ts";

const form = (entries: Record<string, string | Blob>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.append(k, v);
  return f;
};

describe("getStr", () => {
  it("trim し、未指定とファイルは空文字", () => {
    expect(getStr(form({ name: "  山田太郎 \n" }), "name")).toBe("山田太郎");
    expect(getStr(form({}), "name")).toBe("");
    expect(getStr(form({ file: new Blob(["x"]) }), "file")).toBe("");
  });

  it("NUL を落とす（細工した送信）", () => {
    expect(getStr(form({ name: "\u0000紙\u0000コップ\u0000" }), "name")).toBe("紙コップ");
    expect(getStr(form({ name: " \u0000 " }), "name")).toBe("");
  });

  it("既定で long の上限が付く", () => {
    expect(getStr(form({ memo: "あ".repeat(TEXT_LIMITS.long + 10) }), "memo")).toHaveLength(TEXT_LIMITS.long);
  });

  it("上限は文字単位で切り、絵文字を割らない", () => {
    const v = getStr(form({ name: "🍙🍙🍙" }), "name", { max: 2 });
    expect(v).toBe("🍙🍙");
    expect(v.isWellFormed()).toBe(true);
  });

  it("getStrOrNull は空を null にする", () => {
    expect(getStrOrNull(form({ name: "  " }), "name")).toBeNull();
    expect(getStrOrNull(form({ name: "a" }), "name")).toBe("a");
  });
});

describe("getRowCount", () => {
  it("正の整数だけを受け、上限で丸める", () => {
    expect(getRowCount(form({ rows: "3" }), "rows")).toBe(3);
    expect(getRowCount(form({ rows: String(MAX_FORM_ROWS + 1) }), "rows")).toBe(MAX_FORM_ROWS);
    expect(getRowCount(form({ rows: "5" }), "rows", 4)).toBe(4);
    for (const v of ["", "0", "-1", "1.5", "Infinity", "1e400", "abc"]) {
      expect(getRowCount(form({ rows: v }), "rows"), v).toBe(0);
    }
  });
});

describe("フォームの日付", () => {
  it("datetime-local の値を JST として読む", () => {
    expect(parseFormDate("2026-08-01T10:00")?.toISOString()).toBe("2026-08-01T01:00:00.000Z");
    expect(parseFormDate("")).toBeNull();
  });

  it("日付キーは JST の暦日で切り、暦に無い日は null", () => {
    expect(parseFormDateOnly("2026-08-01")).toBe("2026-08-01");
    expect(parseFormDateOnly("2026-08-01T00:30")).toBe("2026-08-01");
    expect(parseFormDateOnly("2026-02-30")).toBeNull();
  });
});
