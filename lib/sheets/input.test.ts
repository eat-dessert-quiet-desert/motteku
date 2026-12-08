import { describe, expect, it } from "vitest";
import { CLAIM_FIELDS, MAX_ITEMS, readClaimForm, readSheetForm, SHEET_FIELDS } from "./input.ts";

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

function claimForm(rows: [string, string, string][], count = rows.length): FormData {
  const fd = new FormData();
  fd.set(CLAIM_FIELDS.token, "t");
  fd.set(CLAIM_FIELDS.displayName, " 山田太郎 ");
  fd.set(CLAIM_FIELDS.rows, String(count));
  rows.forEach(([id, revision, quantity], i) => {
    fd.set(CLAIM_FIELDS.itemId(i), id);
    fd.set(CLAIM_FIELDS.itemRevision(i), revision);
    fd.set(CLAIM_FIELDS.expectedMine(i), "0");
    fd.set(CLAIM_FIELDS.itemQuantity(i), quantity);
  });
  return fd;
}

describe("readClaimForm", () => {
  it("表示名と、品目ごとの版と数を読む（0 は引き受けない行として残す）", () => {
    expect(
      readClaimForm(
        claimForm([
          ["a", "1", "2"],
          ["b", "3", "0"],
        ]),
      ),
    ).toEqual({
      token: "t",
      displayName: "山田太郎",
      rows: [
        { itemId: "a", itemRevision: 1, expectedMine: 0, quantity: 2 },
        { itemId: "b", itemRevision: 3, expectedMine: 0, quantity: 0 },
      ],
    });
  });

  it("品目が無い・版や数が範囲外なら読めない", () => {
    expect(readClaimForm(claimForm([]))).toBeNull();
    expect(readClaimForm(claimForm([["", "1", "1"]]))).toBeNull();
    for (const bad of ["-1", "1.5", "1000", "x", "", "1e2"])
      expect(readClaimForm(claimForm([["a", "1", bad]]))).toBeNull();
    for (const bad of ["0", "-1", "1.5", "x", ""]) expect(readClaimForm(claimForm([["a", bad, "1"]]))).toBeNull();
  });

  it("行数は上限で切る", () => {
    const rows = Array.from({ length: MAX_ITEMS + 5 }, (_, i): [string, string, string] => [`i${i}`, "1", "1"]);
    expect(readClaimForm(claimForm(rows, 1e9))?.rows).toHaveLength(MAX_ITEMS);
  });
});
