/**
 * トーストの一覧（アプリ全体で1つ）。`Form` が結果を積み、`Toaster` が `useSyncExternalStore` で読む。
 * 知らせる口はここだけにする（仕様 ui-parts の UI5。ボタンの横にも出すと二重になる）。
 */

export interface Toast {
  readonly id: number;
  readonly ok: boolean;
  readonly message: string;
}

let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: readonly Toast[]): void {
  toasts = next;
  for (const l of listeners) l();
}

export function showToast(result: { ok: boolean; message: string }): void {
  if (!result.message) return;
  emit([...toasts, { id: nextId++, ok: result.ok, message: result.message }]);
}

export function dismissToast(id: number): void {
  emit(toasts.filter((t) => t.id !== id));
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const toastSnapshot = (): readonly Toast[] => toasts;

const EMPTY: readonly Toast[] = [];
/** サーバー描画では常に空。 */
export const serverToastSnapshot = (): readonly Toast[] => EMPTY;
