/**
 * Playwright MCP のブラウザとサーバーを、プロセスの一覧から見分ける照合の1箇所。
 * 閉じ忘れの Stop フック（.claude/hooks/stop/browser-left-open.ts）と掃除口（scripts/mcp-reap.ts）が同じ関数を読む。
 *
 * ブラウザの見分けは**プロファイルの置き場**で行い、チャンネル名で決め打ちしない。プロファイルは
 * `<OS のキャッシュ>/ms-playwright-mcp/mcp-<channel>-<作業場所のパスの sha256 先頭7桁>` で、真ん中はチャンネル
 * （headless shell なら `chromium-headless-shell`）。チャンネル名で照合すると、設定を変えた日から黙って1件も当たらなくなる。
 *
 * 「自分のもの」は自分の `claude` プロセスの子孫に限る。エディタ拡張では複数のセッションが拡張ホストを共有するので、
 * 祖先を1つ共有していれば自分のもの、と見ると他のスレッドのブラウザまで自分のものに見える。
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename } from "node:path";

export interface Proc {
  readonly pid: number;
  readonly ppid: number;
  /** 起動からの経過分。 */
  readonly minutes: number;
  /** 実行ファイル（`ps` の comm）。 */
  readonly comm: string;
  /** 引数を含むコマンド行。 */
  readonly args: string;
}

/** `ps` の etime（`[[DD-]HH:]MM:SS`）を分に直す。読めなければ 0。 */
export function elapsedMinutes(etime: string): number {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime.trim());
  if (!m) return 0;
  const [, d = "0", h = "0", min = "0"] = m;
  return Number(d) * 1440 + Number(h) * 60 + Number(min);
}

/** `ps -axo pid=,ppid=,etime=,<列>=` の1行を、先頭の3列と残り（空白を含みうる）に分ける。 */
function splitRow(line: string): [number, number, string, string] | undefined {
  const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s(.*)$/.exec(line);
  return m ? [Number(m[1]), Number(m[2]), m[3] ?? "", (m[4] ?? "").trim()] : undefined;
}

/** `ps` の2回の出力（comm と args。どちらも空白を含みうるので別々に取る）を合わせる。 */
export function parsePs(commText: string, argsText: string): Proc[] {
  const args = new Map<number, string>();
  for (const line of argsText.split("\n")) {
    const row = splitRow(line);
    if (row) args.set(row[0], row[3]);
  }
  return commText.split("\n").flatMap((line) => {
    const row = splitRow(line);
    if (!row) return [];
    const [pid, ppid, etime, comm] = row;
    return [{ pid, ppid, minutes: elapsedMinutes(etime), comm, args: args.get(pid) ?? comm }];
  });
}

/** いまのプロセスの一覧。読めなければ空。 */
export function processTable(): Proc[] {
  const ps = (col: string) =>
    execFileSync("ps", ["-axo", `pid=,ppid=,etime=,${col}=`], { encoding: "utf8", timeout: 5_000 });
  try {
    return parsePs(ps("comm"), ps("args"));
  } catch {
    return [];
  }
}

/** 作業場所のパスから、Playwright MCP がプロファイル名の末尾に付ける hash（sha256 の先頭7桁）。 */
export function workspaceHash(path: string): string {
  return createHash("sha256").update(path).digest("hex").slice(0, 7);
}

/**
 * Playwright MCP のブラウザ本体か。`hash` を渡せばその作業場所のプロファイルだけ。
 * `--type=` 付き（レンダラなどの子プロセス）は数えない。
 */
export function isMcpBrowser(args: string, hash?: string): boolean {
  if (/(?:^|\s)--type=/.test(args)) return false;
  const tail = hash ?? "[0-9a-f]{7}";
  return new RegExp(`(?:^|\\s)--user-data-dir=\\S*/ms-playwright-mcp/mcp-[^/\\s]+-${tail}(?:\\s|$)`).test(args);
}

/** プロファイル名（`mcp-chromium-headless-shell-<hash>`）。無ければ undefined。 */
export function profileOf(args: string): string | undefined {
  return /--user-data-dir=\S*\/ms-playwright-mcp\/(mcp-[^/\s]+)/.exec(args)?.[1];
}

/** Playwright MCP のサーバー（`npm exec @playwright/mcp@…` と、その子の `playwright-mcp`）。 */
export function isMcpServer(args: string): boolean {
  return /@playwright\/mcp@|\/playwright-mcp(?:\s|$)/.test(args);
}

/** `pid` から親を辿った列（自分を含む）。 */
export function ancestorsOf(table: readonly Proc[], pid: number): number[] {
  const parent = new Map(table.map((p) => [p.pid, p.ppid]));
  const out: number[] = [];
  for (let p: number | undefined = pid; p !== undefined && p > 1 && !out.includes(p); p = parent.get(p)) out.push(p);
  return out;
}

const isClaude = (p: Proc) => ["claude", "claude-code"].includes(basename(p.comm));

/** `pid` の祖先のうち、いちばん近い `claude` プロセス。無ければ undefined。 */
export function ownerClaude(table: readonly Proc[], pid: number): number | undefined {
  const byPid = new Map(table.map((p) => [p.pid, p]));
  return ancestorsOf(table, pid).find((a) => {
    const p = byPid.get(a);
    return p !== undefined && isClaude(p);
  });
}

/** `pid` が `ancestor` の子孫か。 */
export function isDescendant(table: readonly Proc[], pid: number, ancestor: number): boolean {
  return ancestorsOf(table, pid).includes(ancestor);
}

/**
 * まだ動いているか。終わって親に回収されていないもの（ゾンビ）は動いていないとみなす
 * （`kill -0` はゾンビにも成功するので、それだけだと閉じたブラウザを「残っている」と数え続ける）。
 */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    return !execFileSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8", timeout: 5_000 })
      .trim()
      .startsWith("Z");
  } catch {
    return false;
  }
}
