/**
 * 開いたままの Playwright のブラウザを、そのセッション自身に閉じさせる（Stop）。
 *
 * なぜ要るか: プロファイルは作業場所ごとに1つで、Chrome は1プロファイル1プロセス。1つ残ると、同じ作業場所の
 * 後続のセッションが全部 `Browser is already in use` で画面を確かめられなくなる。閉じ忘れは「閉じる番が来なかった」
 * とき（人がツールを却下した・`navigate` が失敗してもブラウザは開いている）に起き、指示書では塞がらない。
 *
 * 見るのは自分の `claude` プロセスの子孫のブラウザだけ（他の作業場所・他のスレッドには触らない）。
 * 画面を見ている最中に言わないよう、最後に Playwright を使ってからしきい値（既定 15 分）経っていなければ黙る。
 * 照合は scripts/lib/mcp-browser.ts の1箇所。
 */
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { toJsonArray, toJsonObject, parseJson } from "../../../lib/json.ts";
import { isDescendant, isMcpBrowser, type Proc } from "../../../scripts/lib/mcp-browser.ts";

export const IDLE_MINUTES = 15;

/** transcript の末尾だけを読む（「直近に使ったか」を見るだけなので、見つからなければ「直近ではない」で正しい）。 */
const TAIL_BYTES = 1024 * 1024;

export function transcriptTail(path: string): string[] {
  const size = statSync(path).size;
  const length = Math.min(size, TAIL_BYTES);
  const buf = Buffer.alloc(length);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, length, size - length);
  } finally {
    closeSync(fd);
  }
  return buf.toString("utf8").split("\n");
}

/**
 * 最後に Playwright のツールを呼んだ時刻（ミリ秒）。道具名で見るのは、本文に `browser_close` と書いただけの
 * ターンを「使った」と数えないため。
 */
export function lastPlaywrightUse(lines: readonly string[]): number | undefined {
  let last: number | undefined;
  for (const line of lines) {
    const entry = toJsonObject(parseJson(line));
    if (entry["type"] !== "assistant") continue;
    const content = toJsonArray(toJsonObject(entry["message"])["content"]);
    const used = content.some((c) => {
      const o = toJsonObject(c);
      return o["type"] === "tool_use" && typeof o["name"] === "string" && o["name"].startsWith("mcp__playwright__");
    });
    const at = typeof entry["timestamp"] === "string" ? Date.parse(entry["timestamp"]) : NaN;
    if (used && !Number.isNaN(at)) last = at;
  }
  return last;
}

export interface LeftOpenInput {
  readonly table: readonly Proc[];
  /** 自分の `claude` プロセス。 */
  readonly owner: number;
  readonly lastUse: number | undefined;
  readonly now: number;
  readonly idleMinutes: number;
}

/** 止める理由。黙るなら undefined。 */
export function browserLeftOpen({ table, owner, lastUse, now, idleMinutes }: LeftOpenInput): string | undefined {
  const open = table.filter((p) => isMcpBrowser(p.args) && isDescendant(table, p.pid, owner)).length;
  if (open === 0) return undefined;
  if (lastUse !== undefined && now - lastUse < idleMinutes * 60_000) return undefined;
  return (
    `Playwright のブラウザがこのセッションの分だけ ${open} 個開いたままで、最後に使ってから ${idleMinutes} 分以上経っている。\n\n` +
    "`mcp__playwright__browser_close` で閉じてから終わる。残すと、この作業場所の後続のセッションが全部 `Browser is already in use` で画面を確かめられなくなる。\n\n" +
    "まだ画面を見るなら閉じなくてよい（このメッセージは1回しか出ない）。他の作業場所・他のスレッドのブラウザには触らない（`pkill` は使わない）。"
  );
}
