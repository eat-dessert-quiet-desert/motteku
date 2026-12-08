/**
 * 入力欄とボタンのクラス（仕様 ui-parts の UI1）。画面ごとに書き分けると、高さ・角丸・押せない見た目が揃わない。
 * スマホで押しやすい高さ（48px）と、iOS が拡大しない文字の大きさ（16px）を下限にする。
 */

export function fieldClass(): string {
  return "h-12 w-full min-w-0 rounded-xl border border-line bg-surface px-4 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 user-invalid:border-2 user-invalid:border-danger aria-invalid:border-2 aria-invalid:border-danger";
}

const BUTTON = {
  /** その画面でいちばん押させたい操作。 */
  primary: "bg-brand text-on-brand hover:bg-brand-strong",
  /** 補助の操作。 */
  secondary: "border border-line bg-surface text-ink hover:bg-canvas",
} as const;

export type ButtonVariant = keyof typeof BUTTON;

export function buttonClass(variant: ButtonVariant): string {
  return `inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON[variant]}`;
}

/** アイコンだけのボタン（40px 角）。色は呼び出し側が足す。何のボタンかは `aria-label` で渡す。 */
export function iconButtonClass(): string {
  return "grid size-10 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";
}
