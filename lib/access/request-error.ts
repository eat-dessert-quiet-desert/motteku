/**
 * リクエストの処理中に出た例外を、Workers Logs に残す1行の JSON にする。呼ぶのは `instrumentation.ts` の `onRequestError` だけ。
 *
 * 実際のパス（`request.path`）は受け取らない。共有リンクの値はパスに入り、DB にはハッシュしか置いていないので、
 * ログに書くとリンクを持たない人（ログを読める運営者）が表を開けてしまう。経路の形（`/o/[token]`）だけを書く。
 */
import { isUniqueViolation } from "../db/errors.ts";

/** vinext が `onRequestError` の第3引数に渡すもののうち、記録に使う分。 */
export interface RequestErrorContext {
  readonly routePath: string;
  readonly routeType: string;
  readonly renderSource?: string | undefined;
}

const routes = new Map([
  ["/", "/"],
  ["/o/[token]", "/o/[token]"],
  ["/o/:token", "/o/[token]"],
  ["/s/[token]", "/s/[token]"],
  ["/s/:token", "/s/[token]"],
  ["/api/hello", "/api/hello"],
  ["/api/csp-report", "/api/csp-report"],
  ["/proxy", "/proxy"],
]);
const methods = new Set(["GET", "HEAD", "POST", "OPTIONS"]);
const types = new Set(["render", "route", "action", "proxy"]);

export function requestErrorLine(error: unknown, method: string, context: RequestErrorContext): string {
  return JSON.stringify({
    event: "request_error",
    method: methods.has(method) ? method : "other",
    routePath: routes.get(context.routePath) ?? "other",
    routeType: types.has(context.routeType) ? context.routeType : "other",
    category: isUniqueViolation(error) ? "db_conflict" : "request_failed",
  });
}
