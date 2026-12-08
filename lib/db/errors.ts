/**
 * DB 制約に当たった例外の見分け（仕様 db の DB12 を D1 に読み替えたもの）。
 *
 * D1 の例外はエラーコードを持たず、SQLite の文言（`UNIQUE constraint failed: …`）だけを持つ。
 * drizzle はそれを `cause` に包んで投げ直すので、最上位だけを見ると拾えない。`cause` を辿って文言で見る。
 */
import { errorChain } from "../error-chain.ts";

/** 一意制約（表示名の重なり・同じ品目の二重の引き受け）に当たった例外か。同時の操作で負けただけの人にエラー画面を見せないために使う。 */
export function isUniqueViolation(e: unknown): boolean {
  return errorChain(e).some((c) => c instanceof Error && c.message.includes("UNIQUE constraint failed"));
}

/** migration のトリガーが表・参加者の新しい行を止めた。 */
export function isCapacityViolation(error: unknown): boolean {
  return errorChain(error).some((cause) => cause instanceof Error && cause.message.includes("MOTTEKU_CAPACITY"));
}
