/**
 * 表を作るフォームと引き受けのフォームの値を読む。画面（components/sheets/ItemRows.tsx・ClaimRows.tsx）と欄の名前・上限をここで揃える。
 *
 * ブラウザの検査（required・min・max）を外した送信も来る前提で、サーバーでも同じ線で切る。
 */
import { type FormFields, getRowCount, getStr, readDigits, TEXT_LIMITS } from "../forms.ts";

/** 欄の名前。 */
export const SHEET_FIELDS = {
  title: "title",
  intent: "create-intent",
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
export function readSheetForm(formData: FormFields): SheetInput | null {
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

/** 引き受けのフォームの欄の名前。 */
export const CLAIM_FIELDS = {
  /** 参加用リンクの値（hidden）。 */
  token: "token",
  /** 表示名。参加した後のフォームには無い。 */
  displayName: "display-name",
  /** 品目の行数（hidden）。 */
  rows: "rows",
  itemId: (i: number) => `item-${i}-id`,
  /** 画面に読み込んだ時点の品目の版（hidden）。 */
  itemRevision: (i: number) => `item-${i}-revision`,
  expectedMine: (i: number) => `item-${i}-mine`,
  itemQuantity: (i: number) => `item-${i}-quantity`,
} as const;

export interface ClaimFormInput {
  readonly token: string;
  /** 空なら未入力。 */
  readonly displayName: string;
  /** 数が 0 の行は「引き受けない（取り消す）」。 */
  readonly rows: readonly {
    readonly itemId: string;
    readonly itemRevision: number;
    readonly expectedMine: number;
    readonly quantity: number;
  }[];
}

/** 読めなければ null（品目が1つも無い・版や数が範囲外）。 */
export function readClaimForm(formData: FormFields): ClaimFormInput | null {
  const rows: { itemId: string; itemRevision: number; expectedMine: number; quantity: number }[] = [];
  const seen = new Set<string>();
  const count = getRowCount(formData, CLAIM_FIELDS.rows, MAX_ITEMS);
  for (let i = 0; i < count; i++) {
    const itemId = getStr(formData, CLAIM_FIELDS.itemId(i), { max: TEXT_LIMITS.short });
    const itemRevision = readDigits(getStr(formData, CLAIM_FIELDS.itemRevision(i)));
    const expectedMine = readDigits(getStr(formData, CLAIM_FIELDS.expectedMine(i)));
    if (expectedMine === null || expectedMine > REQUIRED_MAX) return null;
    const quantity = readDigits(getStr(formData, CLAIM_FIELDS.itemQuantity(i)));
    if (itemId === "" || itemRevision === null || itemRevision < 1) return null;
    if (quantity === null || quantity > REQUIRED_MAX) return null;
    if (seen.has(itemId)) return null;
    seen.add(itemId);
    rows.push({ itemId, itemRevision, expectedMine, quantity });
  }
  if (rows.length === 0) return null;
  return {
    token: getStr(formData, CLAIM_FIELDS.token, { max: TEXT_LIMITS.short }),
    displayName: getStr(formData, CLAIM_FIELDS.displayName, { max: TEXT_LIMITS.short }),
    rows,
  };
}
