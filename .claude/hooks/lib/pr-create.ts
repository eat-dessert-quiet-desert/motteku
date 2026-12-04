/**
 * `gh pr create` の読み取り（向け先・本文）。PR を作る瞬間に本文を見るフック（checks/design-memo.ts・checks/closes-issue.ts・checks/pr-body-length.ts）が共有する。
 *
 * 本文は直書き（`--body` / `-b`）・ファイル（`--body-file` / `-F`。`-` ならヒアドキュメント）の全部を読む。
 * 読めなければ `body` は `undefined`（呼び手は素通りの合図として扱う）。
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verbOf, type SimpleCommand } from "./shell.ts";

/** `gh pr create` の読み取った中身。本文が読めなければ `body` は `undefined`。 */
export interface PrCreate {
  readonly dir: string;
  readonly base: string;
  readonly head: string | undefined;
  readonly body: string | undefined;
  /** `--fill` 系（本文をコミットのメッセージから作る）。 */
  readonly fill: boolean;
}

/** コマンドの並びから `gh pr create` を探して読む。`cd <dir> &&` は追う。無ければ `undefined`。 */
export function readPrCreate(commands: readonly SimpleCommand[], cwd: string): PrCreate | undefined {
  let dir = cwd;
  for (const command of commands) {
    const verb = verbOf(command);
    if (verb === "cd" && command.argv[1] !== undefined) dir = resolve(dir, command.argv[1]);
    if (verb !== "gh") continue;
    const args = command.argv.slice(1);
    const positional = args.filter((a) => !a.startsWith("-"));
    if (positional[0] !== "pr" || positional[1] !== "create") continue;
    return parseCreate(command, args, dir);
  }
  return undefined;
}

function parseCreate(command: SimpleCommand, args: readonly string[], dir: string): PrCreate {
  let base = "main";
  let head: string | undefined;
  let body: string | undefined;
  let fill = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    const eq = arg.indexOf("=");
    const flag = arg.startsWith("--") && eq > 0 ? arg.slice(0, eq) : arg;
    const inline = flag === arg ? undefined : arg.slice(eq + 1);
    const value = (): string | undefined => inline ?? args[++i];
    if (flag === "--base" || flag === "-B") base = value() ?? base;
    else if (flag === "--head" || flag === "-H") head = value();
    else if (flag === "--body" || flag === "-b") body = value();
    else if (flag === "--body-file" || flag === "-F") body = readBodyFile(value(), command, dir);
    else if (flag.startsWith("--fill")) fill = true;
  }
  return { dir, base, head, body, fill };
}

function readBodyFile(path: string | undefined, command: SimpleCommand, dir: string): string | undefined {
  if (path === undefined) return undefined;
  if (path === "-") return command.stdinBodies.length > 0 ? command.stdinBodies.join("\n") : undefined;
  try {
    return readFileSync(resolve(dir, path), "utf8");
  } catch {
    return undefined;
  }
}

/** 本文から HTML コメント（テンプレートの説明）を除いたもの。本文を見る判定は、書かれた文だけを見る。 */
export function writtenText(body: string): string {
  return body.replace(/<!--[\s\S]*?-->/g, "");
}
