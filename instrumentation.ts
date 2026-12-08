/**
 * 例外を記録する口。vinext が描画・Server Action・Route Handler で拾った例外をここへ渡す。
 * vinext の既定の出力は `VINEXT_QUIET`（cloudflare.config.ts）で止めてあり、ここが唯一の口。中身は lib/access/request-error.ts。
 */
import { requestErrorLine, type RequestErrorContext } from "./lib/access/request-error.ts";

export function onRequestError(
  error: unknown,
  request: { readonly method: string },
  context: RequestErrorContext,
): void {
  console.error(requestErrorLine(error, request.method, context));
}
