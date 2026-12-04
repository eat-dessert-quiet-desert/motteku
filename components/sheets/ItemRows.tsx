/**
 * 表を作るフォームの品目の行。名前と必要数を1行に並べ、＋で行を足し、ゴミ箱で取り除く。
 * 必要数は − / ＋ で増減する（スマホで数字の鍵盤を出さずに済む）。欄の名前と上限は lib/sheets/input.ts と揃える。
 */
"use client";
import { useState } from "react";
import { MAX_ITEMS, REQUIRED_MAX, REQUIRED_MIN, SHEET_FIELDS } from "../../lib/sheets/input.ts";
import { fieldClass } from "../field.ts";
import { Icon } from "../Icon.tsx";
import { TEXT_LIMITS } from "../../lib/forms.ts";

interface Row {
  readonly key: number;
  readonly required: number;
}

const FIRST_ROWS = 3;

export function ItemRows() {
  const [rows, setRows] = useState<readonly Row[]>(() =>
    Array.from({ length: FIRST_ROWS }, (_, key) => ({ key, required: REQUIRED_MIN })),
  );
  const [nextKey, setNextKey] = useState(FIRST_ROWS);

  const setRequired = (key: number, required: number) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, required } : r)));
  const add = () => {
    setRows((rs) => [...rs, { key: nextKey, required: REQUIRED_MIN }]);
    setNextKey((k) => k + 1);
  };
  const remove = (key: number) => setRows((rs) => rs.filter((r) => r.key !== key));

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">品目と必要数</legend>
      <input type="hidden" name={SHEET_FIELDS.rows} value={rows.length} />
      <ul className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <li key={row.key} className="flex items-center gap-2">
            <input
              name={SHEET_FIELDS.itemName(i)}
              aria-label={`品目${i + 1}`}
              placeholder="品目"
              maxLength={TEXT_LIMITS.short}
              required={i === 0}
              autoComplete="off"
              className={fieldClass()}
            />
            <input type="hidden" name={SHEET_FIELDS.itemRequired(i)} value={row.required} />
            <Stepper label={`品目${i + 1}の必要数`} value={row.required} onChange={(n) => setRequired(row.key, n)} />
            <button
              type="button"
              onClick={() => remove(row.key)}
              disabled={rows.length === 1}
              aria-label={`品目${i + 1}を取り除く`}
              className="grid size-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:invisible"
            >
              <Icon name="remove" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={add}
        disabled={rows.length >= MAX_ITEMS}
        aria-label="品目を足す"
        className="flex h-12 items-center justify-center rounded-xl border-2 border-dashed border-line text-muted hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:hidden"
      >
        <Icon name="add" className="size-6 shrink-0" />
      </button>
    </fieldset>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const step =
    "grid size-10 place-items-center rounded-lg text-ink hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-30";
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-12 shrink-0 items-center rounded-xl border border-line bg-surface px-1"
    >
      <button
        type="button"
        aria-label="減らす"
        disabled={value <= REQUIRED_MIN}
        onClick={() => onChange(value - 1)}
        className={step}
      >
        <Icon name="decrease" className="size-4 shrink-0" />
      </button>
      <output aria-live="polite" className="w-7 text-center text-base font-bold tabular-nums">
        {value}
      </output>
      <button
        type="button"
        aria-label="増やす"
        disabled={value >= REQUIRED_MAX}
        onClick={() => onChange(value + 1)}
        className={step}
      >
        <Icon name="add" className="size-4 shrink-0" />
      </button>
    </div>
  );
}
