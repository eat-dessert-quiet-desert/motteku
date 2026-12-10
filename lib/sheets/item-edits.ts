import { type FormFields, getStr, readDigits, TEXT_LIMITS } from "../forms.ts";
import { MAX_ITEMS, REQUIRED_MAX, REQUIRED_MIN } from "./input.ts";

export interface EditableItem {
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly required: number;
}

export interface ItemEdit extends EditableItem {
  readonly kind: "add" | "change" | "remove";
}

export const EDIT_COUNT = "edit-count";
export const editField = (index: number, field: keyof ItemEdit) => `edit-${index}-${field}`;

/** 消した行と足した行が同時にあると、差分は最大で表示行数の2倍になる。 */
export function readItemEdits(form: FormFields): ItemEdit[] | null {
  const count = readDigits(getStr(form, EDIT_COUNT));
  if (count === null || count > 2 * MAX_ITEMS) return null;
  const edits: ItemEdit[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < count; i++) {
    const field = (key: keyof ItemEdit) => getStr(form, editField(i, key), { max: TEXT_LIMITS.short });
    const kind = field("kind");
    const id = field("id");
    const revision = readDigits(field("revision"));
    const required = readDigits(field("required"));
    const name = field("name");
    if (kind !== "add" && kind !== "remove" && kind !== "change") return null;
    if (!id || ids.has(id) || !name || revision === null || (kind === "add" ? revision !== 0 : revision < 1))
      return null;
    if (required === null || required < REQUIRED_MIN || required > REQUIRED_MAX) return null;
    ids.add(id);
    edits.push({ kind, id, revision, required, name });
  }
  return edits;
}

/** 開いてから触った行だけを送る。他のタブの変更を古い値で巻き戻さない。 */
export function changedItems(original: readonly EditableItem[], rows: readonly EditableItem[]): ItemEdit[] {
  const before = new Map(original.map((item) => [item.id, item]));
  const kept = new Set(rows.map((item) => item.id));
  const edits: ItemEdit[] = original.filter((item) => !kept.has(item.id)).map((item) => ({ ...item, kind: "remove" }));
  for (const row of rows) {
    const prev = before.get(row.id);
    if (prev?.name === row.name && prev.required === row.required) continue;
    edits.push({ ...row, kind: prev ? "change" : "add" });
  }
  return edits;
}
