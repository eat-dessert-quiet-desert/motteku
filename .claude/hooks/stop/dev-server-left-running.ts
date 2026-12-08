/**
 * 立てっぱなしの dev サーバーを、そのセッション自身に止めさせる（Stop）。
 *
 * なぜ要るか: 「見終えたら止める」は手順書に書いてあるが、見張るものが無かった。「localhost の URL をください」を
 * 「立てたまま渡す」と読んで残す形が起きる。URL は文字列で渡せば足り、見る人がそのとき `pnpm dev` を立てればよい。
 * 残すと、workerd ごと動き続け、`pnpm wt:rm` が worktree を消せず、後から立てた dev サーバーは別のポートになる
 * （渡した URL が古いほうを指す）。
 *
 * 見るのは自分の `claude` プロセスの子孫の dev サーバーだけ（他の作業場所・他のスレッドには触らない）。
 * 画面を見ている最中に言わないよう、最後に Playwright を使ってからしきい値（既定 10 分）経っていなければ黙る。
 * 画面の確認をしていないセッション（Playwright を使っていない）では、残っているだけで言う。
 * 照合は scripts/lib/dev-server.ts、子孫の見分けは scripts/lib/mcp-browser.ts の1箇所。
 */
import { devServers } from "../../../scripts/lib/dev-server.ts";
import { isDescendant, type Proc } from "../../../scripts/lib/mcp-browser.ts";

export const DEV_IDLE_MINUTES = 10;

export interface LeftRunningInput {
  readonly table: readonly Proc[];
  /** 自分の `claude` プロセス。 */
  readonly owner: number;
  /** 最後に Playwright を使った時刻（ミリ秒）。使っていなければ undefined。 */
  readonly lastUse: number | undefined;
  readonly now: number;
  readonly idleMinutes: number;
  /** dev サーバーの作業場所（cwd）の引き方。止める口は作業場所ごとなので、理由に場所を並べる。 */
  readonly cwdOf?: (pid: number) => string | undefined;
}

/** 止める理由。黙るなら undefined。 */
export function devServerLeftRunning({
  table,
  owner,
  lastUse,
  now,
  idleMinutes,
  cwdOf,
}: LeftRunningInput): string | undefined {
  const mine = devServers(table).filter((p) => isDescendant(table, p.pid, owner));
  const running = mine.length;
  if (running === 0) return undefined;
  if (lastUse !== undefined && now - lastUse < idleMinutes * 60_000) return undefined;
  const since =
    lastUse === undefined ? "このセッションは画面の確認をしていない" : `画面の確認から ${idleMinutes} 分以上経っている`;
  const dirs = [...new Set(mine.flatMap((p) => cwdOf?.(p.pid) ?? []))];
  const where = dirs.length === 0 ? "" : `立てた場所: ${dirs.join("、")}。`;
  return (
    `このセッションが立てた dev サーバーが ${running} 本動いたままで、${since}。\n\n` +
    "立てた作業場所で `pnpm dev:stop` を流して止めてから終わる（作業場所と持ち主を確かめて、このセッションの分だけ止める）。" +
    where +
    "localhost の URL を渡すだけなら立てておかない。URL は文字列で渡せば足り、見る人がそのとき `pnpm dev` を立てればよい。" +
    "残すと workerd ごと動き続け、`pnpm wt:rm` が worktree を消せず、後から立てた dev サーバーは別のポートになる。\n\n" +
    "いま人に画面を見てもらっている最中なら止めなくてよい（このメッセージは1回しか出ない）。他の作業場所・他のスレッドの dev サーバーには触らない（`pkill` は使わない）。"
  );
}
