/** tests/agent の共通部品。 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..", "..");

export function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

/** 追跡しているファイルと、まだ追跡していないがコミットされうるファイル（gitignore 済みを除く）。 */
export function repoFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((f) => f !== "");
}

/** frontmatter（`---` で囲んだ先頭）を、`key: value` の1行ずつの辞書と本文に分ける。 */
export function frontmatter(text: string): { fields: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const fields: Record<string, string> = {};
  for (const line of (m?.[1] ?? "").split("\n")) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv?.[1]) fields[kv[1]] = kv[2] ?? "";
  }
  return { fields, body: m ? text.slice(m[0].length) : text };
}

/** 字数の上限に当たったときの文。上限は「棚卸しせよ」の合図なので、削り方の置き場を指す。 */
export function overBudgetMessage(what: string, chars: number, limit: number): string {
  return (
    `${what} が ${chars} 字で、上限 ${limit} 字を超えた。書き足すのをやめるのではなく、` +
    "skill `claude-config` の「上限に当たったとき」の観点で削ってから足す。削っても要るなら上限を上げ、理由を PR 本文に書く。"
  );
}

/** PreToolUse のフックを、settings.json と同じ入口（run.sh）で1回流す。 */
export function runHook(input: unknown, env: Record<string, string> = {}): { stdout: string; status: number | null } {
  const r = spawnSync(join(ROOT, ".claude", "hooks", "run.sh"), ["pre-tool-use.ts"], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT, ...env },
  });
  return { stdout: r.stdout, status: r.status };
}
