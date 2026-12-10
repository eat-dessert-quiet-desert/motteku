/**
 * 送信ボタン（仕様 ui-parts の UI7）。素の `<button type="submit">` は lint が落とす。
 *
 * - 二重送信は ref で同期的に止める（disabled は再描画が間に合わず、連打の2打目が通る）
 * - ブラウザの必須チェックで submit が起きないなら、ロックしない（直した後の押下まで握り潰さない）
 * - 終わったら押したボタンへフォーカスを返す（disabled にしたことでフォーカスが body に落ちる）
 * - hydration が終わるまで押せない（`usePressGate`）。入力欄は止めない
 */
"use client";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, type ButtonVariant } from "./field.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { usePressGate } from "./press-gate.ts";

export function SubmitButton({
  icon,
  children,
  waitingLabel,
  variant = "primary",
}: {
  icon: IconName;
  children: ReactNode;
  waitingLabel?: string;
  variant?: ButtonVariant;
}) {
  const { pending } = useFormStatus();
  const { blocked } = usePressGate();
  const locked = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      return;
    }
    if (!wasPending.current) return;
    wasPending.current = false;
    locked.current = false;
    button.current?.focus();
  }, [pending]);

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (locked.current) {
      e.preventDefault();
      return;
    }
    // 必須チェックで止まる押下はロックしない（submit が起きず、pending が立たないので解けなくなる）。
    if (e.currentTarget.form?.checkValidity() === false) return;
    locked.current = true;
  };

  return (
    <button
      ref={button}
      type="submit"
      onClick={onClick}
      disabled={waitingLabel !== undefined || pending || blocked}
      aria-busy={pending || undefined}
      className={buttonClass(variant)}
    >
      <Icon
        name={pending || waitingLabel !== undefined ? "pending" : icon}
        className={pending ? "size-5 shrink-0 motion-safe:animate-spin" : undefined}
      />
      {waitingLabel ?? children}
    </button>
  );
}
