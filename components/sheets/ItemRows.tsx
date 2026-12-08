/** 作成フォームの行。表示順で送信し、入力とフォーカスは行の安定キーで持ち回る。 */
"use client";
import { useFormStatus } from "react-dom";
import { useLayoutEffect, useRef, useState } from "react";
import { TEXT_LIMITS } from "../../lib/forms.ts";
import { MAX_ITEMS, REQUIRED_MAX, REQUIRED_MIN, SHEET_FIELDS } from "../../lib/sheets/input.ts";
import { changedItems, EDIT_COUNT, editField, type EditableItem, type ItemEdit } from "../../lib/sheets/item-edits.ts";
import { Icon } from "../Icon.tsx";
import { Stepper } from "../Stepper.tsx";
import { TextField } from "../TextField.tsx";

interface Row extends EditableItem {
  key: number;
}

export function ItemRows({ initial }: { initial?: readonly EditableItem[] }) {
  const { pending } = useFormStatus();
  const [original] = useState(initial);
  const [rows, setRows] = useState<Row[]>(
    () =>
      original?.map((item, key) => ({ ...item, key })) ?? [
        { key: 0, id: "", revision: 0, name: "", required: REQUIRED_MIN },
      ],
  );
  const [confirmKey, setConfirmKey] = useState<number | null>(null);
  const nextKey = useRef(rows.length);
  const focusKey = useRef<number | null>(original ? 0 : null);
  const edits = original
    ? changedItems(
        original,
        rows.filter((row) => row.revision > 0 || row.name.trim() !== ""),
      )
    : [];
  const needsItem = rows.every((row) => row.name.trim() === "");

  useLayoutEffect(() => {
    if (focusKey.current !== null) document.getElementById(`item-name-${focusKey.current}`)?.focus();
    focusKey.current = null;
  }, [rows]);

  const update = (key: number, change: Partial<Pick<Row, "name" | "required">>) =>
    setRows((rs) => rs.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const add = () => {
    const key = nextKey.current++;
    focusKey.current = key;
    const id = original ? crypto.randomUUID() : "";
    setRows((rs) => [...rs, { key, id, revision: 0, name: "", required: REQUIRED_MIN }]);
    setConfirmKey(null);
  };

  const remove = (row: Row, index: number) => {
    if ((row.revision > 0 || row.name.trim()) && confirmKey !== row.key) {
      setConfirmKey(row.key);
      return;
    }
    focusKey.current = (rows[index + 1] ?? rows[index - 1])?.key ?? null;
    setRows((rs) => rs.filter((r) => r.key !== row.key));
    setConfirmKey(null);
  };

  return (
    <fieldset disabled={original !== undefined && pending} className="sheet-rows flex flex-col gap-3">
      <legend className="mb-3 font-bold">品目（1つ以上必須）</legend>
      <input type="hidden" name={SHEET_FIELDS.rows} value={rows.length} />
      {original && <EditFields edits={edits} />}
      <ul className="flex flex-col gap-4">
        {rows.map((row, i) => {
          const label = `品目${i + 1}`;
          const confirming = confirmKey === row.key;
          return (
            <li key={row.key} className="sheet-row">
              <div className="sheet-row__label">
                <TextField
                  id={`item-name-${row.key}`}
                  label={label}
                  name={SHEET_FIELDS.itemName(i)}
                  placeholder="例：紙皿"
                  maxLength={TEXT_LIMITS.short}
                  required={row.revision > 0 || (needsItem && i === 0)}
                  autoComplete="off"
                  value={row.name}
                  onChange={(e) => update(row.key, { name: e.currentTarget.value })}
                />
              </div>
              <Stepper
                name={SHEET_FIELDS.itemRequired(i)}
                includeInForm={row.name.trim() !== ""}
                subject={label + "の"}
                label="必要数"
                value={row.required}
                min={REQUIRED_MIN}
                max={REQUIRED_MAX}
                onChange={(required) => update(row.key, { required })}
              />
              <button
                type="button"
                onClick={() => remove(row, i)}
                disabled={rows.length === 1}
                aria-label={label + (confirming ? "の削除を確定" : "を取り除く")}
                className="control-focus inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-xl text-muted hover:bg-canvas hover:text-danger disabled:hidden"
              >
                <Icon name="remove" />
                {confirming && "削除を確定"}
              </button>
              {confirming && (
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById(`item-name-${row.key}`)?.focus();
                    setConfirmKey(null);
                  }}
                  className="control-focus min-h-12 rounded-xl px-2 font-bold"
                >
                  残す
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={add}
        disabled={rows.length >= MAX_ITEMS}
        aria-label="品目を足す"
        className="control-focus flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-control text-muted hover:border-brand hover:text-brand disabled:hidden"
      >
        <Icon name="add" />
        品目を足す
      </button>
    </fieldset>
  );
}

function EditFields({ edits }: { edits: readonly ItemEdit[] }) {
  const fields = ["kind", "id", "revision", "name", "required"] as const;
  return (
    <>
      <input type="hidden" name={EDIT_COUNT} value={edits.length} />
      {edits.map((edit, i) =>
        fields.map((field) => (
          <input type="hidden" key={edit.id + field} name={editField(i, field)} value={edit[field]} />
        )),
      )}
    </>
  );
}
