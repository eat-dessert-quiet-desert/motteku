import { describe, expect, it } from "vitest";
import { MAX_ITEMS, readSheetForm, SHEET_FIELDS } from "./input.ts";

function form(title: string, rows: [string, string][], count = rows.length): FormData {
  const fd = new FormData();
  fd.set(SHEET_FIELDS.title, title);
  fd.set(SHEET_FIELDS.rows, String(count));
  rows.forEach(([name, required], i) => {
    fd.set(SHEET_FIELDS.itemName(i), name);
    fd.set(SHEET_FIELDS.itemRequired(i), required);
  });
  return fd;
}

describe("readSheetForm", () => {
  it("表題と品目を読み、名前が空の行は飛ばす", () => {
    expect(
      readSheetForm(
        form(" BBQ ", [
          ["炭", "2"],
          ["", "1"],
          ["お茶", "6"],
        ]),
      ),
    ).toEqual({
      title: "BBQ",
      items: [
        { name: "炭", required: 2 },
        { name: "お茶", required: 6 },
      ],
    });
  });

  it("表題が空・品目が無い・必要数が範囲外なら読めない", () => {
    expect(readSheetForm(form("", [["炭", "1"]]))).toBeNull();
    expect(readSheetForm(form("BBQ", [["", "1"]]))).toBeNull();
    for (const bad of ["0", "-1", "1.5", "1000", "x", ""]) expect(readSheetForm(form("BBQ", [["炭", bad]]))).toBeNull();
  });

  it("行数は上限で切る（細工した行数でループを回させない）", () => {
    const rows = Array.from({ length: MAX_ITEMS + 5 }, (_, i): [string, string] => [`品${i}`, "1"]);
    expect(readSheetForm(form("BBQ", rows, 1e9))?.items).toHaveLength(MAX_ITEMS);
  });
});
