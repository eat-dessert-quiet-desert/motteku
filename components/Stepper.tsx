/**
 * 数を − / ＋ で増減する（スマホで数字の鍵盤を出さずに済む）。値を持つのは呼ぶ側で、フォームへは呼ぶ側の hidden が載せる。
 * 端（`min`・`max`）に着いた側のボタンは押せない見た目になる。`min` と `max` が同じなら、どちらも押せない。
 * 読み込み（hydration）が終わるまでも押せない（押せるのに数が変わらないより、押せないと見せる。press-gate.ts）。
 */
"use client";
import { iconButtonClass } from "./field.ts";
import { Icon } from "./Icon.tsx";
import { usePressGate } from "./press-gate.ts";

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  /** 何の数か（読み上げ用）。 */
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const { blocked } = usePressGate();
  const step = `${iconButtonClass()} text-ink hover:bg-canvas disabled:opacity-30`;
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-12 shrink-0 items-center rounded-xl border border-line bg-surface px-1"
    >
      <button
        type="button"
        aria-label="減らす"
        disabled={blocked || value <= min}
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
        disabled={blocked || value >= max}
        onClick={() => onChange(value + 1)}
        className={step}
      >
        <Icon name="add" className="size-4 shrink-0" />
      </button>
    </div>
  );
}
