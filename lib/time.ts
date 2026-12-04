/**
 * 時間の単位（ミリ秒）と、JST の暦日を切り出す純粋関数。暦日の切り方はここだけで決める。
 *
 * ▼ 実行環境は UTC、壁時計は JST
 *   本番の Workers はタイムゾーンを持たず UTC で動く。一方、開催日や「今日」は日本の利用者が読む
 *   JST（UTC+9・夏時間なし）の暦で決める。`getFullYear()` / `setHours()` / `new Date("2026-07-21T10:00")`
 *   は**実行環境の TZ** で解釈されるため、手元（JST）と本番（UTC）で 9 時間ずれる。
 *   テストは本番と同じ `TZ=UTC` で回す（vitest.config.ts）。JST の壁時計が要るときはここの関数を通す。
 *   別の固定オフセットの国で使うなら `JST_OFFSET_MS` と `JST_OFFSET_LABEL`（並べて置いてある）を直す。
 *
 * ▼ 単位の掛け算は名前にする
 *   `24 * 60 * 60 * 1000` は書き写した先で桁を1つ間違えても型では落ちず、「1日ずれた表」の形でしか
 *   露見しない。式ではなく定数と関数を1本にして、日付の境界の判断を1箇所で決める。
 *   月・年は暦の都合で固定ミリ秒にならないので定数を置かない（`jstMidnightUtc()` の繰り上がりに任せる）。
 *
 * ローカル TZ の Date API・`toISOString().slice()`・`as DayKey` は、このファイルの外では lint が落とす
 * （eslint.config.mjs）。依存を持たない純 TS なので、クライアントコンポーネントからも読める。
 */

/** 1秒（ミリ秒）。Cookie の max-age のように秒と行き来するところで使う。 */
export const SECOND_MS = 1000;

/** 1分（ミリ秒）。 */
export const MINUTE_MS = 60 * SECOND_MS;

/** 1時間（ミリ秒）。 */
export const HOUR_MS = 60 * MINUTE_MS;

/** 1日（ミリ秒）。 */
export const DAY_MS = 24 * HOUR_MS;

/** 1週間（ミリ秒）。 */
export const WEEK_MS = 7 * DAY_MS;

/**
 * 日本時間（JST, UTC+9）のオフセット。夏時間を持たないので固定オフセットで正しい。
 * +9時間ずらしてから `getUTC*()` / ISO を切ると、実行環境の TZ に依らず JST の暦が取れる。
 */
export const JST_OFFSET_MS = 9 * HOUR_MS;

/** `JST_OFFSET_MS` を ISO 8601 のオフセット表記にしたもの。オフセットを変えるときは両方を直す。 */
export const JST_OFFSET_LABEL = "+09:00";

/**
 * DB から読んだ日時（`Date` / 文字列 / 欠損）を `Date | null` にそろえる。不正な値は `null`。
 * D1 は日時を文字列か数値で返すので、型を `Date` と書いても実行時は文字列のことがある。
 * これは「瞬間」を受け取り直すだけで、暦日は切らない（日付キーは `jstDayKey()`）。
 */
export function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ─────────────────────────────────────────────
// JST の暦日を切り出す／組み立てる
//
// 「日付キー」= JST の暦で切った "YYYY-MM-DD"。DB の日付・URL のクエリ・<input type="date"> の値は
// すべてこの形なので、生成も検証も解釈もここを通す。
// ─────────────────────────────────────────────

/**
 * 日付キー "YYYY-MM-DD"（JST の暦日）。**素の `string` とは別の型**にしてある。
 *
 * 表示用の書式（"2026/08/01" や「8月1日（土）」）を日付キーの位置へ渡すと、どちらも `string` なので
 * 型では止まらず、保存した日付が黙って消える形で壊れる。受け取る位置を型で名指しして渡せなくする。
 * `DayKey` は `string` の部分型なので、表示・比較・URL へはそのまま渡せる。
 *
 * brand ではなくテンプレートリテラル型にしたのは、テストの `"2026-08-01"` をそのまま通すため
 * （brand だと全部キャストになり、キャストが増えるほど型で止める意味が薄れる）。
 * 桁の妥当性（"1-2-3"）までは型で見ないので、外から来た文字列は `parseDayKey()` か `isDayKey()` を通す。
 */
export type DayKey = `${number}-${number}-${number}`;

/** 素の文字列に `DayKey` を名乗らせる唯一の場所（形を組み立てた直後にだけ通す）。 */
function asDayKey(s: string): DayKey {
  return s as DayKey;
}

/**
 * UTC の瞬間を JST の壁時計に読み替えた Date。`getUTC*()` / `toISOString()` で JST の年月日時が取れる。
 * ⚠ 戻り値は「9時間ずれた別の瞬間」なので、切り出し以外の用途に持ち回らない。
 */
function toJst(d: Date): Date {
  return new Date(d.getTime() + JST_OFFSET_MS);
}

/** JST の暦日のキー "YYYY-MM-DD"。 */
export function jstDayKey(d: Date): DayKey {
  return asDayKey(toJst(d).toISOString().slice(0, 10));
}

/** JST の時刻 "HH:mm"。 */
export function jstTimeKey(d: Date): string {
  return toJst(d).toISOString().slice(11, 16);
}

/** JST の暦日の通し番号（1970-01-01 JST = 0）。日数の差に使う。 */
export function jstEpochDay(d: Date): number {
  return Math.floor((d.getTime() + JST_OFFSET_MS) / DAY_MS);
}

/** JST の暦で見た年・月・日（m は 1〜12）。 */
export function jstYmd(d: Date): { y: number; m: number; d: number } {
  const j = toJst(d);
  return { y: j.getUTCFullYear(), m: j.getUTCMonth() + 1, d: j.getUTCDate() };
}

/** 曜日の1文字ラベル（0:日曜 … 6:土曜）。画面で "日月火…" を書き写さない。 */
export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** `WEEKDAY_LABELS` のどれか。 */
export type WeekdayLabel = (typeof WEEKDAY_LABELS)[number];

/**
 * JST の暦で見た曜日の1文字ラベル（「土」）。
 * ⚠ `d.getDay()` はローカル TZ の曜日なので、本番（UTC）では JST 0:00〜8:59 が前日になる。
 */
export function jstWeekdayLabel(d: Date): WeekdayLabel {
  // getUTCDay() は 0〜6 しか返さないので、`?? "日"` に落ちることは無い（添字の型を満たすため）。
  return WEEKDAY_LABELS[toJst(d).getUTCDay()] ?? "日";
}

/**
 * JST の y年 m月 d日 0:00 に当たる UTC の瞬間（m は 1〜12）。
 * `Date.UTC` と同じく範囲外の m / d は暦どおり繰り上がる（m=13 → 翌年1月、d=0 → 前月末日）。
 */
export function jstMidnightUtc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d) - JST_OFFSET_MS);
}

/** その瞬間を含む JST の暦日の 0:00 に当たる UTC の瞬間。 */
export function jstDayStartUtc(d: Date): Date {
  return new Date(jstEpochDay(d) * DAY_MS - JST_OFFSET_MS);
}

/**
 * その瞬間を含む JST の暦日の末尾（23:59:59.999）に当たる UTC の瞬間。終端を含む範囲の条件に使う。
 * ⚠ `setHours(23, 59, 59, 999)` はローカル TZ の日末なので使わない。
 */
export function jstDayEndUtc(d: Date): Date {
  return new Date(jstDayStartUtc(d).getTime() + DAY_MS - 1);
}

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" の形か（暦として妥当かまでは見ない。URL のクエリの門前払い用）。 */
export function isDayKey(v: string | null | undefined): v is DayKey {
  return v != null && DAY_KEY.test(v);
}

/**
 * "YYYY-MM-DD" → その日 0:00（JST）に当たる UTC の瞬間。形が違う・暦に無い日は null。
 * `Date.UTC` は 2026-02-31 を黙って翌月へ繰り上げるので、往復で一致するかを見て弾く。
 */
export function parseDayKey(v: string | null | undefined): Date | null {
  const m = DAY_KEY.exec(v ?? "");
  if (!m) return null;
  const at = jstMidnightUtc(Number(m[1]), Number(m[2]), Number(m[3]));
  return jstDayKey(at) === v ? at : null;
}

/** 日付キーを days 日ずらしたキー（負数で過去）。形が違えば null。 */
export function shiftDayKey(v: string | null | undefined, days: number): DayKey | null {
  const at = parseDayKey(v);
  return at ? jstDayKey(new Date(at.getTime() + days * DAY_MS)) : null;
}

/** オフセットを持たない日時（`<input type="date">` / `"datetime-local"` の値）。 */
const NAIVE_WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/** オフセットまで書いた ISO 8601 の日時（`...Z` / `...+09:00`）。 */
const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * 壁時計の日時を JST の瞬間として読む。不正・空なら null。
 *
 * `<input type="datetime-local">` は `"2026-07-21T10:00"` のようにオフセットを持たない値を送る。
 * `new Date(s)` に渡すと実行環境のローカル TZ で解釈され、本番（UTC）では 19:00 JST になる。
 * オフセット付き（`...Z` / `+09:00`）は絶対時刻が決まっているのでそのまま読む。
 * どちらでもない形（"2026/07/21 10:00" など）も `new Date()` はローカル TZ で読むので、null にする。
 */
export function parseJstWallClock(raw: string | null | undefined): Date | null {
  const s = (raw ?? "").trim();
  if (s === "") return null;
  const m = NAIVE_WALL_CLOCK.exec(s);
  if (!m) return WITH_OFFSET.test(s) ? toDate(s) : null;
  const day = parseDayKey(m[1]);
  if (!day) return null;
  const [hh, mi, ss] = [Number(m[2] ?? 0), Number(m[3] ?? 0), Number(m[4] ?? 0)];
  if (hh > 23 || mi > 59 || ss > 59) return null;
  return new Date(day.getTime() + hh * HOUR_MS + mi * MINUTE_MS + ss * SECOND_MS);
}
