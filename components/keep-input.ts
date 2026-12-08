/**
 * 送信が失敗して戻ってきたときに、書いた内容を入力欄へ戻す判断（仕様 ui-parts の UI4）。
 *
 * React 19 は `<form action={関数}>` の完了後にフォームを DOM の `reset()` で既定値へ戻す。
 * 成功なら既定値は保存後の値へ差し替わっているが、失敗だと**書いた内容が全部消え、トーストだけが残る**。
 * 「失敗したら入力は必ず残る」を共通の `Form` の保証にするため、判断をここ1箇所に置く。
 *
 * DOM の実体には依存せず、要る性質だけを `FieldLike` で受ける（判断を node の単体テストで固定するため）。
 */

/** `<option>` のうち、ここで見る性質だけ。 */
export interface OptionLike {
  selected: boolean;
  defaultSelected: boolean;
}

/** 入力欄のうち、ここで見る性質だけ（input / textarea / select）。 */
export interface FieldLike {
  tagName: string;
  type?: string;
  value: string;
  checked?: boolean;
  defaultValue?: string;
  defaultChecked?: boolean;
  /** select のときだけ入る。 */
  options?: ArrayLike<OptionLike>;
  /** 書き戻す時点でまだ画面にあるか（React が作り直した欄には書き戻さない）。 */
  isConnected?: boolean;
}

/** 値・チェック・選択（select の各 option を "0101" の形にしたもの）の3点で表した状態。 */
export interface FieldState {
  value: string;
  checked: boolean;
  options: string;
}

/**
 * 控えない input の type。hidden は React が値を持つ（書き戻すと制御している値と食い違う）。
 * file はスクリプトから値を入れられない。残りはボタン。
 */
const EXCLUDED_INPUT_TYPES = new Set(["hidden", "file", "submit", "reset", "button", "image"]);

export function isKeptField(el: FieldLike): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag !== "input") return false;
  return !EXCLUDED_INPUT_TYPES.has((el.type ?? "text").toLowerCase());
}

function isToggle(el: FieldLike): boolean {
  const type = (el.type ?? "").toLowerCase();
  return type === "checkbox" || type === "radio";
}

function optionFlags(options: ArrayLike<OptionLike>, pick: (o: OptionLike) => boolean): string {
  return Array.from(options, (o) => (pick(o) ? "1" : "0")).join("");
}

/**
 * いまの状態。select は option の選択だけで表す（`defaultValue` を持たないので値で比べると必ず食い違う）。
 * チェックボックス・ラジオは入り切りだけを見る（`value` は固定）。
 */
export function currentState(el: FieldLike): FieldState {
  if (el.options) return { value: "", checked: false, options: optionFlags(el.options, (o) => o.selected) };
  if (isToggle(el)) return { value: "", checked: el.checked ?? false, options: "" };
  return { value: el.value, checked: false, options: "" };
}

/** リセットで戻る先（既定値）の状態。 */
export function defaultState(el: FieldLike): FieldState {
  if (el.options) return { value: "", checked: false, options: optionFlags(el.options, (o) => o.defaultSelected) };
  if (isToggle(el)) return { value: "", checked: el.defaultChecked ?? false, options: "" };
  return { value: el.defaultValue ?? "", checked: false, options: "" };
}

function sameState(a: FieldState, b: FieldState): boolean {
  return a.value === b.value && a.checked === b.checked && a.options === b.options;
}

/** リセット直前に控えた入力欄1つ分。 */
export interface KeptField {
  el: FieldLike;
  value: FieldState;
  defaults: FieldState;
}

export function snapshotFields(elements: Iterable<FieldLike>): KeptField[] {
  const kept: KeptField[] = [];
  for (const el of elements) {
    if (isKeptField(el)) kept.push({ el, value: currentState(el), defaults: defaultState(el) });
  }
  return kept;
}

/**
 * 書き戻してよいか。次を全部満たすときだけ。
 *  1. まだ画面にある
 *  2. 既定値が送信時から変わっていない（変わっていれば、サーバーが返した新しい値の方が正しい）
 *  3. いまの値が既定値と同じ（リセットで戻された。送信後に打ち直した入力は触らない）
 *  4. 控えた値が既定値と違う（同じなら書き戻すものが無い）
 */
export function shouldRestore(kept: KeptField): boolean {
  if (kept.el.isConnected === false) return false;
  const defaults = defaultState(kept.el);
  if (!sameState(defaults, kept.defaults)) return false;
  if (!sameState(currentState(kept.el), defaults)) return false;
  return !sameState(kept.value, defaults);
}

function applyState(el: FieldLike, state: FieldState): void {
  if (el.options) {
    Array.from(el.options).forEach((o, i) => {
      o.selected = state.options[i] === "1";
    });
    return;
  }
  if (isToggle(el)) {
    el.checked = state.checked;
    return;
  }
  el.value = state.value;
}

/** 条件を満たす欄だけ書き戻し、書き戻した数を返す。 */
export function restoreFields(kept: readonly KeptField[]): number {
  let restored = 0;
  for (const f of kept) {
    if (!shouldRestore(f)) continue;
    applyState(f.el, f.value);
    restored += 1;
  }
  return restored;
}
