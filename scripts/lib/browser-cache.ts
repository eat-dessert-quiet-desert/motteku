/**
 * 実ブラウザの層（vitest の browser）の事前バンドルの置き場を、vitest のプロセスごとに分ける（仕様 quality-gate の QG2）。
 *
 * browser の層は `optimizeDeps.force` で起動のたびに事前バンドルを作り直す。置き場が作業場所に1つだと、
 * 同じ作業場所で別の vitest が起動した瞬間に、走っている方の配信元が足元から消えて「全件のときだけ」読み込みで落ちる。
 * 毎回作り直しているので、プロセスをまたいだ使い回しは元から無い。分けても遅くならない。
 *
 * 自分の置き場は終了時に消す。`kill -9` で残った分は、次に設定を読んだ誰かが「持ち主が居ないもの」だけ消す。
 * **生きているプロセスの置き場には触らない**（それを消すのが、塞ぎたい不具合そのもの）。
 */
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";

/** 置き場の親（頂点からの相対）。中はプロセスの pid ごと。 */
export const BROWSER_CACHE_PARENT = "node_modules/.vite/browser";

/**
 * pid のプロセスが居るか。EPERM は「居るが他人のもの」なので居る側に倒す（消す側の判定なので、迷ったら消さない）。
 * scripts/lib/mcp-browser.ts の `isRunning` は逆に EPERM とゾンビを「居ない」に倒す（残っているブラウザを数える側）ので使わない。
 */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e instanceof Error && "code" in e && e.code === "EPERM";
  }
}

/** 持ち主の居ない置き場だけを消す。名前が pid でないものには触らない。 */
export function sweepStaleBrowserCaches(parent: string, alive: (pid: number) => boolean = isAlive): string[] {
  let names: string[];
  try {
    names = readdirSync(parent);
  } catch {
    return [];
  }
  const stale = names.filter((n) => /^\d+$/.test(n) && !alive(Number(n)));
  for (const n of stale) rmSync(path.join(parent, n), { recursive: true, force: true });
  return stale;
}

/** このプロセスの置き場。古い置き場を片づけ、終了時に自分の分を消す。 */
export function browserCacheDir(root: string): string {
  const parent = path.join(root, BROWSER_CACHE_PARENT);
  const dir = path.join(parent, String(process.pid));
  sweepStaleBrowserCaches(parent);
  process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
