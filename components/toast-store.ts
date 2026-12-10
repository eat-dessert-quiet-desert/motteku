/**
 * 最新のトースト（アプリ全体で1件）。`Form` が結果を渡し、`Toaster` が `useSyncExternalStore` で読む。
 * 知らせる口はここだけにする（仕様 ui-parts の UI5。ボタンの横にも出すと二重になる）。
 */

export interface Toast {
  readonly id: number;
  /** 失敗を表示するフォーム。成功はページ共通の器へ渡す。 */
  readonly owner: symbol | null;
  readonly ok: boolean;
  readonly message: string;
}

let current: Toast | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: Toast | null): void {
  current = next;
  for (const l of listeners) l();
}

export function showToast(result: { ok: boolean; message: string }, owner: Toast["owner"]): void {
  emit(
    result.message ? { id: nextId++, ok: result.ok, message: result.message, owner: result.ok ? null : owner } : null,
  );
}

export function dismissToast(id: number): void {
  if (current?.id === id) emit(null);
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const toastSnapshot = (): Toast | null => current;

/** サーバー描画では常に空。 */
export const serverToastSnapshot = (): null => null;
