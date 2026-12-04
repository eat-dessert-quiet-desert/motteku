/**
 * DB 制約に当たった例外の見分け（仕様 db の DB12 を D1 に読み替えたもの）。
 *
 * D1 の例外はエラーコードを持たず、SQLite の文言（`UNIQUE constraint failed: …`）だけを持つ。
 * drizzle はそれを `cause` に包んで投げ直すので、最上位だけを見ると拾えない。`cause` を辿って文言で見る。
 */

const MAX_DEPTH = 5;

function causes(e: unknown): unknown[] {
  const out: unknown[] = [];
  let cur = e;
  while (cur instanceof Error && out.length < MAX_DEPTH) {
    out.push(cur);
    cur = cur.cause;
  }
  return out;
}

/** 一意制約（表示名の重なり・同じ品目の二重の引き受け）に当たった例外か。同時の操作で負けただけの人にエラー画面を見せないために使う。 */
export function isUniqueViolation(e: unknown): boolean {
  return causes(e).some((c) => c instanceof Error && c.message.includes("UNIQUE constraint failed"));
}
