/**
 * リクエストの処理中に出た例外を、Workers Logs に残す1行の JSON にする。呼ぶのは `instrumentation.ts` の `onRequestError` だけ。
 *
 * 実際のパス（`request.path`）は受け取らない。共有リンクの値はパスに入り、DB にはハッシュしか置いていないので、
 * ログに書くとリンクを持たない人（ログを読める運営者）が表を開けてしまう。経路の形（`/o/[token]`）だけを書く。
 */

/** vinext が `onRequestError` の第3引数に渡すもののうち、記録に使う分。 */
export interface RequestErrorContext {
  readonly routePath: string;
  readonly routeType: string;
  readonly renderSource?: string | undefined;
}

const MAX_CAUSES = 5;
const MAX_STACK = 4000;

interface ErrorPart {
  readonly name: string;
  readonly message: string;
  readonly digest?: string;
  readonly stack?: string;
}

function partOf(e: unknown, withStack: boolean): ErrorPart {
  if (!(e instanceof Error)) return { name: typeof e, message: String(e) };
  const digest = (e as { digest?: unknown }).digest;
  return {
    name: e.name,
    message: e.message,
    ...(typeof digest === "string" ? { digest } : {}),
    ...(withStack && e.stack !== undefined ? { stack: e.stack.slice(0, MAX_STACK) } : {}),
  };
}

/**
 * drizzle は D1 の例外を `cause` に包んで投げ直すので、元の文言まで辿って残す。
 * スタックは一番外の分だけ（包み直した例外のスタックはほぼ同じ行の繰り返しになる）。
 */
function chainOf(e: unknown): ErrorPart[] {
  const out: ErrorPart[] = [partOf(e, true)];
  let cur: unknown = e instanceof Error ? e.cause : undefined;
  while (cur !== undefined && out.length < MAX_CAUSES) {
    out.push(partOf(cur, false));
    cur = cur instanceof Error ? cur.cause : undefined;
  }
  return out;
}

export function requestErrorLine(error: unknown, method: string, context: RequestErrorContext): string {
  return JSON.stringify({
    event: "request_error",
    method,
    routePath: context.routePath,
    routeType: context.routeType,
    ...(context.renderSource === undefined ? {} : { renderSource: context.renderSource }),
    errors: chainOf(error),
  });
}
