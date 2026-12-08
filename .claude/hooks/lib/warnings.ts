/**
 * 警告の段にある判定（checks/index.ts の WARNINGS）が当たった回数を残す。
 *
 * 新しく止めたい操作は、まず警告で回して回数を見てから deny にする（.claude/rules/agent-tooling.md）。
 * 置き場は本体のクローンの `.git/hook-warnings.log`。全 worktree で1本になり、コミットに入らない
 * （`.git/wt-prune.log` と同じ置き方）。1行1件で `日時<TAB>判定の名前<TAB>作業場所の名前`。
 * コマンドの本文は残さない（引数に何が入っているか分からないため）。見方は docs/agents.md。
 */
import { appendFileSync, readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { workTreeOf } from "./repo.ts";

export const WARNING_LOG = "hook-warnings.log";

/** 全 worktree で共有している `.git`（本体のクローンのもの）。読めなければ `undefined`。 */
export function commonGitDir(cwd: string): string | undefined {
  const tree = workTreeOf(cwd);
  if (tree === undefined) return undefined;
  const dotGit = join(tree.root, ".git");
  if (tree.isMainClone) return dotGit;
  try {
    const pointer = readFileSync(dotGit, "utf8").trim();
    if (!pointer.startsWith("gitdir:")) return undefined;
    const gitDir = resolve(tree.root, pointer.slice("gitdir:".length).trim());
    const common = readFileSync(join(gitDir, "commondir"), "utf8").trim();
    const dir = isAbsolute(common) ? common : resolve(gitDir, common);
    return statSync(dir).isDirectory() ? dir : undefined;
  } catch {
    return undefined;
  }
}

/** 1件残す。書けなくても黙って続ける（記録の故障で作業を止めない）。 */
export function recordWarning(cwd: string, name: string, now: Date = new Date()): void {
  try {
    const dir = commonGitDir(cwd);
    if (dir === undefined) return;
    const where = basename(workTreeOf(cwd)?.root ?? cwd);
    appendFileSync(join(dir, WARNING_LOG), `${now.toISOString()}\t${name}\t${where}\n`);
  } catch {
    // 素通り。
  }
}

export function formatWarnings(reasons: readonly string[]): string {
  return reasons.map((r) => `# 警告（止めていない。コマンドはこのまま実行される）\n\n${r}`).join("\n\n");
}
