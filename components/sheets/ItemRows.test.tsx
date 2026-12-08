import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { MAX_ITEMS, SHEET_FIELDS, readSheetForm } from "../../lib/sheets/input.ts";
import { render } from "../../lib/testing/render.tsx";
import { ItemRows } from "./ItemRows.tsx";

async function formWithRows() {
  const c = await render(
    <form>
      <input type="hidden" name={SHEET_FIELDS.title} value="持ち寄り" />
      <ItemRows />
    </form>,
  );
  const form = c.querySelector("form");
  if (!form) throw new Error("フォームが無い");
  return form;
}

function input(form: HTMLFormElement, name: string) {
  const el = form.elements.namedItem(name);
  if (!(el instanceof HTMLInputElement)) throw new Error(name);
  return el;
}

function button(form: HTMLFormElement, label: string) {
  const el = form.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!el) throw new Error(label);
  return el;
}

describe("表の品目行", () => {
  it("先頭が空白だけなら品目を指して止まり、2行目だけ記入しても作れる", async () => {
    const form = await formWithRows();
    const first = input(form, SHEET_FIELDS.itemName(0));
    await userEvent.type(first, "　 ");
    expect(first.checkValidity()).toBe(false);
    const unnamedQuantity = form.querySelector<HTMLInputElement>('input[type="number"]');
    if (!unnamedQuantity) throw new Error("必要数の欄が無い");
    await userEvent.clear(unnamedQuantity);
    await userEvent.click(button(form, "品目を足す"));
    const second = input(form, SHEET_FIELDS.itemName(1));
    expect(document.activeElement).toBe(second);
    await userEvent.type(second, "紙皿");
    expect(second.labels?.[0]?.textContent).toContain("品目2");
    const quantity = input(form, SHEET_FIELDS.itemRequired(1));
    await userEvent.fill(quantity, "50");
    expect(form.checkValidity()).toBe(true);
    expect(readSheetForm(new FormData(form))?.items).toEqual([{ name: "紙皿", required: 50 }]);
  });

  it("上限の行を追加した直後も新しい入力欄に移る", async () => {
    const form = await formWithRows();
    const add = button(form, "品目を足す");
    for (let i = 1; i < MAX_ITEMS; i++) await userEvent.click(add);
    expect(add.disabled).toBe(true);
    expect(document.activeElement).toBe(input(form, SHEET_FIELDS.itemName(MAX_ITEMS - 1)));
  });

  it("途中の空行を外すと次へ、記入済みの末尾を確認して外すと前へ戻る", async () => {
    const form = await formWithRows();
    const first = input(form, SHEET_FIELDS.itemName(0));
    const add = button(form, "品目を足す");
    await userEvent.click(add);
    await userEvent.click(add);
    const last = input(form, SHEET_FIELDS.itemName(2));
    await userEvent.type(last, "氷");
    await userEvent.click(button(form, "品目2を取り除く"));
    expect(document.activeElement).toBe(last);
    expect(last.name).toBe(SHEET_FIELDS.itemName(1));
    await userEvent.click(button(form, "品目2を取り除く"));
    expect(last.value).toBe("氷");
    await userEvent.click(button(form, "品目2の削除を確定"));
    expect(document.activeElement).toBe(first);
    expect(button(form, "品目1を取り除く").disabled).toBe(true);
  });
});
