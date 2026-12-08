/**
 * `pnpm dev:stop`: この作業場所で、このセッションが立てた dev サーバー（`pnpm dev`）だけを止める。
 *
 *   pnpm dev:stop [--dry-run] [--all]
 *
 * `pkill -f vite` は全作業場所・人が見ている画面まで落とすので使わない。止める前に持ち主を2つ確かめる:
 *   1. 作業場所 … プロセスの cwd がこの作業場所（このスクリプトのあるリポジトリのルート）の中。別の worktree のものには触らない
 *   2. セッション … 自分の `claude` プロセスの子孫。同じ作業場所でも、別のセッションや人がターミナルで立てたもの
 *      （前のセッションの残りを含む）は残す（人が画面を見ている最中かもしれない）。それも止めるなら `--all`
 * `claude` の外（人のターミナル）から流したときは 1 だけで決める。
 * 照合は scripts/lib/dev-server.ts、子孫の見分けは scripts/lib/mcp-browser.ts の1箇所。
 *
 * テスト用の差し込み口: `CLAUDE_BROWSER_OWNER_PID`（自分の `claude` の代わり。Stop フック・mcp:reap と同じ）・`DEV_STOP_ROOT`（作業場所の代わり）。
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cliArgs } from "./lib/args.ts";
import { cwdOf, devServerGroup, devServers, isDevServer, isInWorkspace } from "./lib/dev-server.ts";
import { isDescendant, ownerClaude, processTable } from "./lib/mcp-browser.ts";
import { terminate } from "./lib/terminate.ts";

const { values } = cliArgs({
  options: { all: { type: "boolean" }, "dry-run": { type: "boolean" } },
  usage: "pnpm dev:stop [--dry-run] [--all]",
});
const dryRun = values["dry-run"] === true;
const say = (s: string) => console.log(`dev:stop: ${s}`);

const root = realpathSync(process.env["DEV_STOP_ROOT"] || fileURLToPath(new URL("..", import.meta.url))).replace(
  /\/$/,
  "",
);
const table = processTable();
const override = Number(process.env["CLAUDE_BROWSER_OWNER_PID"] ?? "");
const me = override > 0 ? override : ownerClaude(table, process.pid);

const targets: number[] = [];
let elsewhere = 0;
for (const server of devServers(table)) {
  const cwd = cwdOf(server.pid);
  if (cwd === undefined || !isInWorkspace(cwd, root)) {
    elsewhere++;
    continue;
  }
  const mine = me === undefined || isDescendant(table, server.pid, me);
  if (!mine && values.all !== true) {
    say(
      `${server.pid} はこのセッションが立てたものではないので残す（別のセッションか、人がターミナルで立てたもの。それも止めるなら --all）。`,
    );
    continue;
  }
  say(`${dryRun ? "対象" : "止める"} ${server.pid}（${server.minutes} 分前から。cwd は ${cwd}）`);
  targets.push(server.pid);
}

const others = elsewhere > 0 ? `他の作業場所の ${elsewhere} 本には触っていない。` : "";
if (targets.length === 0) {
  say(`この作業場所（${root}）で止める dev サーバーは無い。${others}`);
} else if (dryRun) {
  say(`対象 ${targets.length} 本（--dry-run なので止めていない）。${others}`);
} else {
  // TERM は dev サーバー自身（シムと Node 本体）へ送り、workerd は親に閉じさせる。残ったものだけ KILL する。
  const groups = targets.flatMap((top) => devServerGroup(table, top));
  const killed = await terminate([
    ...groups.filter((p) => isDevServer(p.args)).map((p) => p.pid),
    ...groups.filter((p) => !isDevServer(p.args)).map((p) => p.pid),
  ]);
  for (const pid of killed) say(`${pid} が TERM で終わらなかったので KILL した。`);
  say(`${targets.length} 本の dev サーバーを止めた。${others}`);
}
