/**
 * トーストの器（仕様 ui-parts の UI13）。成功はページ下部、失敗は送信元のフォーム内に置く。
 *
 * - 失敗は `role="alert"` で、閉じるまで残す（読む速さに制限を設けない）
 * - 成功は `noticeDurationMs`（文字数に比例・上限つき）で消す。ポインタが載っている間・中にフォーカスがある間は時計を止める
 * - スマホが主なので、親指の届く下側に出す
 */
"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { iconButtonClass } from "./field.ts";
import { Icon } from "./Icon.tsx";
import { noticeDurationMs } from "./toast-duration.ts";
import { dismissToast, serverToastSnapshot, subscribeToasts, type Toast, toastSnapshot } from "./toast-store.ts";

export function Toaster({ owner = null }: { owner?: symbol | null } = {}) {
  const toast = useSyncExternalStore(subscribeToasts, toastSnapshot, serverToastSnapshot);
  if (!toast || toast.owner !== owner) return null;
  const notice = <ToastItem key={toast.id} toast={toast} />;
  if (owner !== null) return notice;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-70 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {notice}
    </div>
  );
}

function ToastItem({ toast }: { toast: Toast }) {
  const [paused, setPaused] = useState({ pointer: false, focus: false });
  const remaining = useRef(noticeDurationMs(toast.message));
  const held = paused.pointer || paused.focus;

  useEffect(() => {
    if (!toast.ok || held) return;
    const started = Date.now();
    const timer = setTimeout(() => dismissToast(toast.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [toast.ok, toast.id, held]);

  return (
    <div
      role={toast.ok ? "status" : "alert"}
      onPointerEnter={() => setPaused((p) => ({ ...p, pointer: true }))}
      onPointerLeave={() => setPaused((p) => ({ ...p, pointer: false }))}
      onFocus={() => setPaused((p) => ({ ...p, focus: true }))}
      onBlur={() => setPaused((p) => ({ ...p, focus: false }))}
      className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl px-4 py-3 text-base font-bold shadow-lg ${
        toast.ok ? "bg-ink text-on-brand" : "bg-danger text-on-brand"
      }`}
    >
      <Icon name={toast.ok ? "done" : "failed"} />
      <span className="min-w-0 flex-1 break-words">{toast.message}</span>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label="閉じる"
        className={`${iconButtonClass()} -m-2 control-focus-inverse`}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
