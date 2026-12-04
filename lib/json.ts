/**
 * JSON の文字列・DB の JSON 列から読んだ値を、型を `any` に緩めずに扱う。
 *
 * `JSON.parse` の戻り値と、`Array.isArray` で絞った値は `any` になる（lib の宣言が
 * `isArray(arg: any): arg is any[]` のため）。`raw: unknown` を `Array.isArray(raw)` で絞った瞬間に
 * `any[]` へ広がり、その先の綴り間違い（`o.contnet`）が型で落ちなくなる。`strict` でも検知されない
 * （宣言側が `any` なので「暗黙」ではない）。ここを通せば要素は `unknown` のままで、読む前に必ず絞る。
 *
 * `app/`・`components/`・`lib/` で `JSON.parse` / `Array.isArray` を直に書くと lint が落とす
 * （eslint.config.mjs）。依存を持たない純 TS なので、クライアントコンポーネントからも読める。
 */

/**
 * JSON 文字列を `unknown` として解析する。壊れていれば `undefined`。
 * JSON に `undefined` の記法は無いので、`undefined` は「解析に失敗した」を一意に表す
 * （`"null"` は `null` を返すので取り違えない）。
 */
export function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** 配列か判定する。要素は `unknown` のまま絞る（`Array.isArray` と違い `any[]` にしない）。 */
export function isJsonArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** 配列なら要素を `unknown` のまま返し、配列でなければ空配列（欠損・不正な値に耐える読み取り用）。 */
export function toJsonArray(value: unknown): readonly unknown[] {
  return isJsonArray(value) ? value : [];
}

/**
 * オブジェクトなら `Record<string, unknown>` として返し、それ以外（配列・null・プリミティブ）は空オブジェクト。
 * `as Record<string, unknown>` と違い、実際に形を確かめる（保存済みの値に配列が紛れていても「値なし」になる）。
 * 対象は JSON 由来の値だけ（関数は `typeof` が "object" でないので空オブジェクトになる）。
 */
export function toJsonObject(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || isJsonArray(value)) return {};
  return value as Record<string, unknown>;
}
