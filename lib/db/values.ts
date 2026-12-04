/**
 * 区分値の許可値の置き場（仕様 db の DB1）。D1（SQLite）に enum 型は無いので、区分の列は text ＋ CHECK にする。
 *
 * 許可値は `as const` の配列でこのファイルに置き、DB の CHECK は `checkOf()`、アプリの判定は `isAllowed()`（lib/collections.ts）が
 * 同じ配列を読む。いまのスキーマに区分の列は無い。
 */
import { check, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/** SQL に直に埋め込むので、許可値に使える文字を限る。 */
const SAFE_VALUE = /^[a-z0-9_.-]+$/;

/** `column` が `values` のどれかであることを CHECK 制約にする。 */
export function checkOf(name: string, column: AnySQLiteColumn, values: readonly string[]) {
  if (values.length === 0) throw new Error(`${name}: 許可値が空`);
  const bad = values.filter((v) => !SAFE_VALUE.test(v));
  if (bad.length > 0)
    throw new Error(`${name}: 許可値に使えない文字がある（${bad.join(", ")}）。英小文字・数字・_.- だけにする`);
  return check(name, sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`);
}
