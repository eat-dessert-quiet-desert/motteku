/**
 * Server Action が FormData から値を読むときの道具。
 * `String(formData.get(key) ?? "").trim()` を書き写すと、上限・NUL の除去を片方だけ忘れる。
 *
 * 持っていくときに見直す定数: `TEXT_LIMITS` / `MAX_FORM_ROWS`。
 */
import { jstDayKey, parseJstWallClock, type DayKey } from "./time.ts";

/**
 * 入力の長さの上限（文字数）。
 *
 * 参加用リンクは共有された相手も開ける前提なので、長さが無制限だと DB の肥大の入口になる。
 * 上限は「付ける」ものではなく「既定で付いている」もの: `getStr()` は `max` を省けば `long` で切る。
 * 足すべき場所を数え上げる形だと、漏れた側が無制限のまま気づけない。
 */
export const TEXT_LIMITS = {
  /** 表示名・品目名など短い1行の項目。 */
  short: 200,
  /** 自由記述のメモ。 */
  note: 5_000,
  /** 長文。**`getStr()` の既定値**。 */
  long: 20_000,
} as const;

/**
 * 行を「追加」できるフォームの1回の送信で受ける最大行数。
 * 行数はクライアントの hidden で送られてくるので、上限が無いと細工した送信でループが回り続ける。
 */
export const MAX_FORM_ROWS = 200;

/** Server Action の FormData と通常の POST の URLSearchParams に共通する読み口。 */
export type FormFields = Pick<FormData, "get">;

/** `getStr` / `getStrOrNull` の設定。 */
export interface GetStrOptions {
  /** 最大文字数。超えた分は切り詰める。既定は `TEXT_LIMITS.long`（無制限ではない）。 */
  readonly max?: number;
}

/**
 * NUL（U+0000）を落とす。入力欄からは打てないが、FormData は NUL を通すので細工した送信では入る。
 * SQLite（D1）は NUL を含む文字列を保存できても、`length()` などの文字列関数が NUL の手前で切るため、
 * 画面と DB で長さや一致の判定が食い違う。読む側で1回落とせば全アクションに効く。
 */
function stripNul(v: string): string {
  return v.replaceAll("\u0000", "");
}

/**
 * 文字（コードポイント）単位で切り詰める。`slice()` は UTF-16 の単位で切るので、
 * 上限が絵文字の途中に来ると壊れた片割れ（孤立サロゲート）が残る。
 */
function truncateChars(v: string, max: number): string {
  const chars = Array.from(v);
  return chars.length > max ? chars.slice(0, max).join("") : v;
}

/** FormData から trim 済みの文字列を取り出す（未指定・ファイルは空文字）。上限を超えた分は切り詰める。 */
export function getStr(formData: FormFields, key: string, opts?: GetStrOptions): string {
  const raw = formData.get(key);
  const v = stripNul(typeof raw === "string" ? raw : "").trim();
  return truncateChars(v, opts?.max ?? TEXT_LIMITS.long);
}

/** `getStr` の空を null にしたもの。 */
export function getStrOrNull(formData: FormFields, key: string, opts?: GetStrOptions): string | null {
  return getStr(formData, key, opts) || null;
}

/**
 * 行を追加できるフォームの行数を読む。正の整数だけを受け、上限（既定 `MAX_FORM_ROWS`）で丸める。
 * `Infinity`・巨大な数・小数・負の数をそのままループの上限にすると、1回の送信でサーバーが回り続ける。
 */
export function getRowCount(formData: FormFields, key: string, max: number = MAX_FORM_ROWS): number {
  const n = Number(getStr(formData, key));
  if (!Number.isInteger(n) || n <= 0) return 0;
  return Math.min(n, max);
}

/**
 * フォームの日時を Date にする。空・不正な値は null。
 * `<input type="datetime-local">` の値はオフセットを持たないので、JST の壁時計として読む（`parseJstWallClock`）。
 * `new Date(x)` のまま保存すると、本番（UTC）で 9 時間ずれ、不正な入力では `Invalid Date` が DB へ向かう。
 */
export function parseFormDate(raw: string | null | undefined): Date | null {
  return parseJstWallClock(raw);
}

/** フォームの日付を日付キー（JST の暦日）にする。暦に無い日・不正な値は null。 */
export function parseFormDateOnly(raw: string | null | undefined): DayKey | null {
  const d = parseFormDate(raw);
  return d ? jstDayKey(d) : null;
}

/** 数字だけの並びを 0 以上の整数にする。空・符号・小数・指数は null（`Number("")` が 0 になるのを通さない）。 */
export function readDigits(raw: string): number | null {
  if (!/^\d{1,15}$/.test(raw)) return null;
  return Number(raw);
}
