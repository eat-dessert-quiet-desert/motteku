/**
 * dev サーバー（`pnpm dev` ＝ `vite dev`）を、プロセスの一覧から見分ける照合の1箇所。
 * 立てっぱなしの Stop フック（.claude/hooks/stop/dev-server-left-running.ts）と止める口（scripts/dev-stop.ts）が同じ関数を読む。
 * 「自分の `claude` の子孫か」は scripts/lib/mcp-browser.ts の `ownerClaude`・`isDescendant` を使い、ここへ書き写さない。
 *
 * `pnpm dev` は3段で立つ: pnpm → `node_modules/.bin/node` の sh のシム → Node 本体（→ workerd）。
 * シムと本体はどちらも引数が `…/vite/bin/vite.js dev` なので、数えるのは親が dev サーバーでないもの（いちばん上）だけ。
 * 起動直後と起動後で姿は変わらない（Next.js の `next dev` → `next-server` のような付け替えは無い）。
 */
import { execFileSync } from "node:child_process";
import { readlinkSync } from "node:fs";
import { basename } from "node:path";
import { isDescendant, type Proc } from "./mcp-browser.ts";

/** vite の前に来てよい語（インタプリタ）。`grep vite dev` や `cat docs/vite dev` を dev サーバーと数えないため。 */
const LAUNCHERS = new Set(["node", "sh", "bash", "env"]);
const VITE = new Set(["vite", "vite.js"]);
/** dev サーバーを立てるサブコマンド。省略（`vite`・`vite --port 3000`）も dev。`build`・`preview` は違う。 */
const DEV_COMMANDS = new Set(["dev", "serve"]);

/**
 * コマンド行が vite の dev サーバーか。空白で語に割って、先頭（インタプリタの後）の vite だけを見る。
 * 空白を含むパスは語が割れて当たらない（見逃す側に倒れる。止める側には倒れない）。
 */
export function isDevServer(args: string): boolean {
  const words = args.trim().split(/\s+/);
  const at = words.findIndex((w) => !LAUNCHERS.has(basename(w)));
  const vite = words[at];
  if (vite === undefined || !VITE.has(basename(vite))) return false;
  const next = words[at + 1];
  return next === undefined || /^-/.test(next) || DEV_COMMANDS.has(next);
}

/** 動いている dev サーバー（シムと本体の重なりは、いちばん上の1つにまとめる）。 */
export function devServers(table: readonly Proc[]): Proc[] {
  const dev = new Set(table.filter((p) => isDevServer(p.args)).map((p) => p.pid));
  return table.filter((p) => dev.has(p.pid) && !dev.has(p.ppid));
}

/** dev サーバー1本ぶんのプロセス（いちばん上と、その子孫: Node 本体・workerd）。 */
export function devServerGroup(table: readonly Proc[], top: number): Proc[] {
  return table.filter((p) => isDescendant(table, p.pid, top));
}

/** プロセスの作業ディレクトリ。読めなければ undefined（Linux は /proc、macOS は lsof）。 */
export function cwdOf(pid: number): string | undefined {
  try {
    return readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    // /proc が無い OS は lsof で引く。
  }
  try {
    const out = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], {
      encoding: "utf8",
      timeout: 5_000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out
      .split("\n")
      .find((l) => l.startsWith("n"))
      ?.slice(1);
  } catch {
    return undefined;
  }
}

/**
 * `dir` が作業場所 `root` の中か。本体のクローンのパスは全 worktree のパスの接頭辞なので、
 * 本体から見たときに `.claude/worktrees/` の下（別の作業場所）を自分のものと数えない。
 */
export function isInWorkspace(dir: string, root: string): boolean {
  if (dir === root) return true;
  if (!dir.startsWith(`${root}/`)) return false;
  return !dir.slice(root.length).startsWith("/.claude/worktrees/");
}
