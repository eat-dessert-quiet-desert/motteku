/** 数量欄そのものを送信する。入力途中の空欄・小数は欄に残し、有効な整数だけ合計に反映する。 */
"use client";
import { useId, useLayoutEffect, useRef } from "react";
import { readDigits } from "../lib/forms.ts";
import { iconButtonClass } from "./field.ts";
import { Icon } from "./Icon.tsx";
import { usePressGate } from "./press-gate.ts";

export function Stepper({
  name,
  includeInForm = true,
  subject,
  label,
  value,
  min,
  max,
  onChange,
}: {
  name: string;
  includeInForm?: boolean;
  subject: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const { blocked } = usePressGate();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const previous = useRef({ value, min, max });
  const step = `${iconButtonClass()} text-ink hover:bg-canvas disabled:opacity-30`;
  const fullLabel = subject + label;

  // ボタン操作や残数の再取得で変わった値だけ、入力中の欄にも反映する。
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { value, min, max };
    if (before.value === value && before.min === min && before.max === max) return;
    const field = input.current;
    if (field && (!field.validity.valid || field.valueAsNumber !== value)) {
      field.value = String(value);
      field.setCustomValidity("");
    }
  }, [value, min, max]);

  return (
    <div className="grid w-fit max-w-full gap-1">
      <label htmlFor={id} className="text-sm font-bold">
        <span className="sr-only">{subject}</span>
        {label}
      </label>
      <div
        role="group"
        aria-label={fullLabel}
        className="flex max-w-full flex-wrap items-center justify-center rounded-xl border border-control bg-surface p-0.5"
      >
        <button
          type="button"
          aria-label={fullLabel + "を減らす"}
          disabled={blocked || value <= min}
          onClick={() => onChange(value - 1)}
          className={step}
        >
          <Icon name="decrease" className="size-4 shrink-0" />
        </button>
        <input
          ref={input}
          id={id}
          name={name}
          // 空の品目行でも編集できる。品目名を入れた行だけをフォームの検証・送信に含める。
          form={includeInForm ? undefined : ""}
          type="number"
          inputMode="numeric"
          step={1}
          required
          min={min}
          max={max}
          defaultValue={value}
          onChange={(e) => {
            const field = e.currentTarget;
            // 小数点・指数を打っている途中の文字列を書き換えない。
            const number = readDigits(field.value);
            field.setCustomValidity(field.value && number === null ? "整数を半角数字で入力" : "");
            if (field.validity.valid && number !== null) onChange(number);
          }}
          className="quantity-input control-focus h-10 min-w-0 rounded-lg border border-control bg-surface text-center text-base font-bold tabular-nums user-invalid:border-2 user-invalid:border-danger"
        />
        <button
          type="button"
          aria-label={fullLabel + "を増やす"}
          disabled={blocked || value >= max}
          onClick={() => onChange(value + 1)}
          className={step}
        >
          <Icon name="add" className="size-4 shrink-0" />
        </button>
      </div>
    </div>
  );
}
