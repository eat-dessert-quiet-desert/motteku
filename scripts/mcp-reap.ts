/**
 * `pnpm mcp:reap`: Playwright MCP の後片付け。自分の作業場所の分か、持ち主のいない孤児だけを落とす。
 *
 *   pnpm mcp:reap [--dry-run] [--hours N]               … 持ち主の `claude` がいない、N 時間（既定 24）より古い MCP サーバー
 *   pnpm mcp:reap --browsers [--dry-run] [--minutes N]  … この作業場所のプロファイルで N 分（既定 30）より前から開いているブラウザ
 *
 * `pkill -f @playwright/mcp` は全作業場所・全スレッドに当たるので使わない。`--browsers` は `Browser is already in use`
 * で詰まったときの口で、落とすのはブラウザだけ（MCP サーバーは残すので、持ち主の次の呼び出しで開き直る）。
 * 自分のセッションのブラウザは落とさず `browser_close` へ案内し、開いたばかりのものは同じ作業場所の別スレッドが
 * 使っているかもしれないので残す。照合は scripts/lib/mcp-browser.ts の1箇所。
 *
 * テスト用の差し込み口: `CLAUDE_BROWSER_OWNER_PID`（自分の `claude` の代わり）・`MCP_REAP_ROOT`（作業場所の代わり）。
 */
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { cliArgs } from "./lib/args.ts";
import {
  ancestorsOf,
  isDescendant,
  isMcpBrowser,
  isMcpServer,
  isRunning,
  ownerClaude,
  processTable,
  profileOf,
  workspaceHash,
} from "./lib/mcp-browser.ts";

const { values } = cliArgs({
  options: {
    browsers: { type: "boolean" },
    "dry-run": { type: "boolean" },
    hours: { type: "string" },
    minutes: { type: "string" },
  },
  usage: "pnpm mcp:reap [--dry-run] [--hours N] | pnpm mcp:reap --browsers [--dry-run] [--minutes N]",
});
const dryRun = values["dry-run"] === true;
const table = processTable();
const override = Number(process.env["CLAUDE_BROWSER_OWNER_PID"] ?? "");
const me = override > 0 ? override : ownerClaude(table, process.pid);
const say = (s: string) => console.log(`mcp:reap: ${s}`);

/** TERM して、5秒待っても残っていれば KILL する。 */
async function terminate(pids: readonly number[]): Promise<void> {
  for (const pid of pids) if (isRunning(pid)) process.kill(pid, "SIGTERM");
  for (let i = 0; i < 5 && pids.some(isRunning); i++) await sleep(1000);
  for (const pid of pids.filter(isRunning)) {
    say(`${pid} が TERM で閉じなかったので KILL する。`);
    process.kill(pid, "SIGKILL");
  }
}

async function reapBrowsers(minutes: number): Promise<void> {
  const root = (process.env["MCP_REAP_ROOT"] || fileURLToPath(new URL("..", import.meta.url))).replace(/\/$/, "");
  const hash = workspaceHash(root);
  const browsers = table.filter((p) => isMcpBrowser(p.args, hash));
  if (browsers.length === 0) return say(`この作業場所のプロファイル（mcp-*-${hash}）で開いているブラウザは無い。`);
  const targets: number[] = [];
  for (const b of browsers) {
    if (me !== undefined && isDescendant(table, b.pid, me)) {
      say(`${b.pid} はこのセッション自身のブラウザ。\`browser_close\` で閉じる。`);
    } else if (b.minutes < minutes) {
      say(
        `${b.pid} は ${b.minutes} 分前に開いたばかりなので残す（同じ作業場所の別スレッドが使っているかもしれない）。`,
      );
    } else {
      say(
        `${dryRun ? "対象" : "閉じる"} ${b.pid}（${b.minutes} 分前から ${profileOf(b.args) ?? ""} を掴んでいる。MCP サーバーは残す）`,
      );
      targets.push(b.pid);
    }
  }
  if (targets.length === 0) return say("落とすものは無かった。");
  if (dryRun) return say(`対象 ${targets.length} 件（--dry-run なので落としていない）。`);
  await terminate(targets);
  say(
    `${targets.length} 件のブラウザを閉じた。持ち主は次に使うときに開き直すだけ。他の作業場所のプロファイルには触っていない。`,
  );
}

async function reapServers(hours: number): Promise<void> {
  const mine = new Set(ancestorsOf(table, process.pid));
  const servers = table.filter((p) => isMcpServer(p.args) && !mine.has(p.pid));
  const orphans = servers.filter((p) => p.minutes >= hours * 60 && ownerClaude(table, p.pid) === undefined);
  for (const p of orphans)
    say(
      `${dryRun ? "対象" : "落とす"} ${p.pid}（${Math.floor(p.minutes / 60)} 時間前に起動・持ち主の claude がいない）`,
    );
  if (orphans.length === 0) {
    say(`持ち主がいない ${hours} 時間より古い MCP サーバーは無い（稼働中 ${servers.length} 本はそのまま）。`);
    say(
      "`Browser is already in use` で詰まっているなら `pnpm mcp:reap --browsers`（この作業場所のブラウザだけ閉じる）。",
    );
    return;
  }
  if (dryRun) return say(`対象 ${orphans.length} 本（--dry-run なので落としていない）。`);
  await terminate(orphans.map((p) => p.pid));
}

const num = (raw: string | undefined, fallback: number) => {
  const n = Number(raw ?? fallback);
  if (!Number.isFinite(n) || n < 0) {
    console.error(`✗ 数で渡す: ${raw}`);
    process.exit(2);
  }
  return n;
};

if (values.browsers) await reapBrowsers(num(values.minutes, 30));
else await reapServers(num(values.hours, 24));
