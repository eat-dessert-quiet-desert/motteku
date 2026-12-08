/**
 * 例外を `cause` の順に並べる。drizzle は D1 の例外を `cause` に包んで投げ直すので、最上位だけを見ると元の文言を拾えない。
 * 一意制約の見分け（lib/db/errors.ts）と例外の記録（lib/access/request-error.ts）が使う。
 */

/** 循環する `cause` や深すぎる包み直しで止まる上限。 */
const MAX_DEPTH = 5;

/** 最上位から順に返す。`Error` でない値は並べるが、その先は辿らない。 */
export function errorChain(e: unknown): unknown[] {
  const out: unknown[] = [];
  let cur = e;
  while (cur !== undefined && out.length < MAX_DEPTH) {
    out.push(cur);
    cur = cur instanceof Error ? cur.cause : undefined;
  }
  return out;
}
