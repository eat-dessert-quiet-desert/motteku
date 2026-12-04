/**
 * スキーマの共通の列（仕様 db の DB2）。主キー・時刻・親への参照は、ここ以外で素に書かない（tests/db-schema.test.ts が落とす）。
 *
 * - 主キーはアプリ側で採番する UUID（text）。多数行を1文で書くとき、戻り値を待たずに子の行を組める
 * - D1（SQLite）に日時の型は無い。時刻は UNIX ミリ秒の整数に揃え、読むと `Date` になる
 * - 親が消えたら子も消す（`on delete cascade`）。D1 は外部キーの制約を常に効かせる
 */
import { integer, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

export const primaryId = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

export const timestamps = () => ({
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
});

/** 親の行への参照。親を消すと子も消える。 */
export const parentId = (name: string, parent: () => AnySQLiteColumn) =>
  text(name).notNull().references(parent, { onDelete: "cascade" });
