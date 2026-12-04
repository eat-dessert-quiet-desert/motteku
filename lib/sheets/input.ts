/**
 * 表を作るフォームの値を読む。画面（components/sheets/ItemRows.tsx）と欄の名前・上限をここで揃える。
 *
 * ブラウザの検査（required・min・max）を外した送信も来る前提で、サーバーでも同じ線で切る。
 */
import { getRowCount, getStr, TEXT_LIMITS } from "../forms.ts";

/** 欄の名前。 */
export const SHEET_FIELDS = {
  title: "title",
  /** 品目の行数（hidden）。 */
  rows: "rows",
  itemName: (i: number) => `item-${i}-name`,
  itemRequired: (i: number) => `item-${i}-required`,
} as const;

/** 1つの表に置ける品目の数の上限。 */
export const MAX_ITEMS = 50;

/** 必要数の範囲。 */
export const REQUIRED_MIN = 1;
export const REQUIRED_MAX = 999;

export interface SheetInput {
  readonly title: string;
  readonly items: readonly { readonly name: string; readonly required: number }[];
}

/** 読めなければ null（表題が空・品目が1つも無い・必要数が範囲外）。名前が空の行は飛ばす。 */
export function readSheetForm(formData: FormData): SheetInput | null {
  const title = getStr(formData, SHEET_FIELDS.title, { max: TEXT_LIMITS.short });
  if (title === "") return null;
  const items: { name: string; required: number }[] = [];
  const rows = getRowCount(formData, SHEET_FIELDS.rows, MAX_ITEMS);
  for (let i = 0; i < rows; i++) {
    const name = getStr(formData, SHEET_FIELDS.itemName(i), { max: TEXT_LIMITS.short });
    if (name === "") continue;
    const required = Number(getStr(formData, SHEET_FIELDS.itemRequired(i)));
    if (!Number.isInteger(required) || required < REQUIRED_MIN || required > REQUIRED_MAX) return null;
    items.push({ name, required });
  }
  return items.length === 0 ? null : { title, items };
}
