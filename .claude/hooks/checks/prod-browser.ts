/**
 * 本番の画面を Playwright で開かせない。
 *
 * なぜ要るか: motteku の表はログインが無く、参加用・幹事用のリンクを開けば誰でも書き込める。エージェントが本番の
 * リンクを開いて押すと、実在の集まりの引き受けや品目が変わる。本番の画面を触るセッションは別の用件（不具合の再現など）で
 * 始まるので、指示書では塞がらない。踏む瞬間に効くのはフックだけ。
 *
 * 道具の名前で絞らず、引数に出る文字列（入れ子も）を全部見る。`browser_evaluate` の `location.href = …` や
 * `browser_network_request` からも本番へ届くため。クリック・入力の引数には URL が出ないので、入口で止まれば足りる。
 *
 * 本番のホスト: Workers の既定の `<Worker 名>.<アカウントのサブドメイン>.workers.dev` と、付けたら独自ドメイン。
 * プレビュー（`<別名か版>-<Worker 名>.<サブドメイン>.workers.dev`）は通す。Worker 名は cloudflare.config.ts と同じ
 * （テストが突き合わせる）。
 *
 * 人が起動時に `CLAUDE_ALLOW_PROD_BROWSER=1` を付けたセッションは通す。エージェントは自分を起こした環境変数を
 * 後から変えられないので、回避の口にはならない。
 */
import type { Check } from "../lib/types.ts";

/** cloudflare.config.ts の Worker の名前。 */
export const WORKER_NAME = "motteku";

/** 独自ドメインを付けたら足す（小文字のホスト名）。 */
export const PROD_CUSTOM_HOSTS: readonly string[] = [];

const HOST = /[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

/** 本番のホストか。 */
export function isProdHost(host: string): boolean {
  const h = host.toLowerCase();
  return new RegExp(`^${WORKER_NAME}\\.[a-z0-9-]+\\.workers\\.dev$`).test(h) || PROD_CUSTOM_HOSTS.includes(h);
}

/** 引数の中の文字列を入れ子まで全部取り出す。 */
function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(stringsOf);
}

/** 引数に出てくる本番のホスト。 */
export function prodHostsIn(input: unknown): string[] {
  const hosts = stringsOf(input).flatMap((s) => s.match(HOST) ?? []);
  return [...new Set(hosts.filter(isProdHost).map((h) => h.toLowerCase()))];
}

export const prodBrowserCheck: Check = ({ tool, toolInput }) => {
  if (!tool.startsWith("mcp__playwright__")) return undefined;
  if (process.env["CLAUDE_ALLOW_PROD_BROWSER"]) return undefined;
  const [host] = prodHostsIn(toolInput);
  if (host === undefined) return undefined;
  return (
    `\`${host}\` は本番。参加用・幹事用のリンクはログイン無しで書き込めるので、開いて押すと実在の集まりの表が変わる。` +
    "画面の確認は手元の dev サーバー（`http://localhost:<port>`）か、プレビューの URL（`<別名>-" +
    `${WORKER_NAME}.…workers.dev\`）で行う。本番でしか確かめられないことなら、人に頼む` +
    "（人が `CLAUDE_ALLOW_PROD_BROWSER=1` を付けて起こしたセッションだけが開ける）。"
  );
};
