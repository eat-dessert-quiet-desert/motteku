/**
 * 楽観ロック（仕様 db の DB9 を D1 に読み替えたもの）。古い画面からの書き込みで、ほかの人が先に直した内容を黙って上書きしない。
 *
 * 画面に読み込んだ時点の版（`revision` 列。lib/db/columns.ts）を持ち帰り、版の一致を UPDATE の `WHERE` に入れて1つ進める。
 * 判定と書き込みが1文なので、同じ版から2本同時に書いても片方だけが通る（D1 は1文ずつ直列に流す）。
 * 0行なら false を返し、呼び出し側は書かずに画面を出し直す。
 *
 * **版を持つ表の UPDATE は全部これを通す。** 1本でも素の `.update()` が残ると、そこだけ版が進まず、
 * 古い画面の版が「まだ最新」と判定されて楽観ロックが黙って効かなくなる。外で書くと tests/db-writes.test.ts が落とす。
 */
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable, SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import type { Db } from "./client.ts";

/** 版（`revision` 列）を持つ表。 */
export type RevisionedTable = SQLiteTable & { readonly id: SQLiteColumn; readonly revision: SQLiteColumn };

export interface SaveIfUnchangedInput<T extends RevisionedTable> {
  readonly table: T;
  /** 対象を1行に絞る条件（主キーなど）と、書いてよい条件。版の条件は書かない（この関数が足す）。 */
  readonly id: string;
  readonly additionalWhere?: SQL;
  /** 画面に読み込んだ時点の版。 */
  readonly revision: number;
  /** 書き換える内容。版は書かない（この関数が進める）。 */
  readonly set: Omit<SQLiteUpdateSetSource<T>, "revision">;
}

/** 版が一致するときだけ書き、版を1つ進める。書けたら true、0行（読み込んだ後に誰かが直した・条件に合わない）なら false。 */
export async function saveIfUnchanged<T extends RevisionedTable>(
  db: Db,
  input: SaveIfUnchangedInput<T>,
): Promise<boolean> {
  if (!Number.isSafeInteger(input.revision) || input.revision < 1) return false;
  const result = await unchangedUpdate(db, input).run();
  return result.meta.changes > 0;
}

/** まとめて保存するときも、1件の保存と同じ条件と版の進め方を使う。 */
export function unchangedUpdate<T extends RevisionedTable>(db: Db, input: SaveIfUnchangedInput<T>) {
  const { table, id, additionalWhere, revision, set } = input;
  return db
    .update(table)
    .set({ ...set, revision: sql`${table.revision} + 1` })
    .where(and(eq(table.id, id), eq(table.revision, revision), additionalWhere));
}
