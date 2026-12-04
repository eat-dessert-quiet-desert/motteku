/**
 * 上限（max-lines.ts の MAX_LINES）を超えたまま残すファイルと、その天井（相対パス → 行数）。
 *
 * 載せるのは、上限を入れた時点で超えていたファイルだけ。新しいファイルは載せずに割る。
 * 行数が減ったら lint が「天井を下げる」「台帳から外す」と言って落とすので、そのとおりに直す。
 */
export const MAX_LINES_LEDGER: Readonly<Record<string, number>> = {};
