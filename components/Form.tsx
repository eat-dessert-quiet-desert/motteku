/**
 * フォーム（仕様 ui-parts の UI4〜UI6）。素の `<form action={…}>` は lint が落とす。
 *
 * - 送信は `callAction` を通す。届かなかった送信（通信断・サーバー落ち）もエラー境界へ抜けず `ok: false` の結果になる
 * - 結果はトーストだけで知らせる。成功の後始末は結果が返った時点の `onSuccess` で行う
 *   （effect で拾うと、無名関数の依存で再発火し、結果と同じ描画で unmount されると走らない）
 * - reset の直前まで編集された入力を控え、失敗したら、React 19 の `reset()` で消えた入力を書き戻す（判断は keep-input.ts）
 * - 呼び出し側の `ref` はそのまま `<form>` へ渡す。部品の中で自分の ref を持つときは、上書きせず合成する
 *   （上書きすると呼び出し側の `requestSubmit` / `reportValidity` が黙って効かなくなる）
 */
"use client";
import {
  createContext,
  type FormEvent,
  type ReactNode,
  type Ref,
  useActionState,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ActionState } from "../lib/access/action-state.ts";
import { callAction } from "./action-call.ts";
import { type KeptField, restoreFields, snapshotFields } from "./keep-input.ts";
import { Toaster } from "./Toaster.tsx";
import { showToast } from "./toast-store.ts";

export const FormResult = createContext<ActionState | null>(null);

export function Form({
  action,
  onSuccess,
  children,
  className,
  ref,
  "aria-label": ariaLabel,
}: {
  action: (formData: FormData) => Promise<ActionState>;
  onSuccess?: (result: ActionState) => void;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLFormElement>;
  "aria-label"?: string;
}) {
  const [owner] = useState(() => Symbol());
  const kept = useRef<KeptField[]>([]);
  const submitted = useRef(new Map<KeptField["el"], KeptField["defaults"]>());

  const [state, formAction] = useActionState<ActionState | null, FormData>(async (_prev, formData) => {
    const result = await callAction(() => action(formData));
    showToast(result, owner);
    if (result.ok) onSuccess?.(result);
    return result;
  }, null);

  // React が reset() した後（同じコミットの中）で、失敗のときだけ書き戻す。
  useLayoutEffect(() => {
    if (state && !state.ok) restoreFields(kept.current);
  }, [state]);

  const fields = (e: FormEvent<HTMLFormElement>) =>
    snapshotFields(Array.from(e.currentTarget.elements, asField).filter((f) => f !== null));
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    submitted.current = new Map(fields(e).map(({ el, defaults }) => [el, defaults]));
  };
  const beforeReset = (e: FormEvent<HTMLFormElement>) => {
    // React がサーバーの既定値も更新した欄は、keep-input の照合で新しい値を優先する。
    kept.current = fields(e).map((field) => ({
      ...field,
      defaults: submitted.current.get(field.el) ?? field.defaults,
    }));
  };

  return (
    <form
      ref={ref}
      action={formAction}
      onSubmit={onSubmit}
      onReset={beforeReset}
      className={className}
      aria-label={ariaLabel}
    >
      <FormResult value={state}>{children}</FormResult>
      <Toaster owner={owner} />
    </form>
  );
}

function asField(el: Element): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
    ? el
    : null;
}
