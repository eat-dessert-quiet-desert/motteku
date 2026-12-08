/**
 * PreToolUse のフック（.claude/hooks/）が、止めるべきものを止め、止めてはいけないものを通すこと。
 * 判定は同じプロセスで checks を呼んで確かめる。入口（run.sh → pre-tool-use.ts）は hooks.shell.test.ts。
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS } from "../../.claude/hooks/checks/index.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { ROOT, settings } from "./helpers.ts";

// 本体のクローン（.git がディレクトリ）と、その中の worktree（.git がファイル）を模した場所。
// 人が起動時に本番を通したセッションで回しても、判定そのものを見る。
delete process.env["CLAUDE_ALLOW_PROD_BROWSER"];

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-hooks-")));
const MAIN = join(BASE, "main");
const TREE = join(MAIN, ".claude", "worktrees", "1-x");
mkdirSync(join(MAIN, ".git"), { recursive: true });
mkdirSync(TREE, { recursive: true });
writeFileSync(join(TREE, ".git"), `gitdir: ${MAIN}/.git/worktrees/1-x\n`);
writeFileSync(join(MAIN, "README.md"), "");
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

type Where = "main" | "tree";

interface Case {
  readonly tool?: string;
  readonly input: string | Record<string, unknown>;
  readonly where?: Where;
}

function denial({ tool = "Bash", input, where = "tree" }: Case): string | undefined {
  const toolInput = typeof input === "string" ? { command: input } : input;
  const cwd = where === "main" ? MAIN : TREE;
  const commands = tool === "Bash" ? commandsOf(String(toolInput["command"])) : undefined;
  if (tool === "Bash" && commands === undefined) return undefined;
  for (const check of CHECKS) {
    const reason = check({ tool, toolInput, cwd, commands });
    if (reason !== undefined) return reason;
  }
  return undefined;
}

const label = (c: Case) => `${c.tool ?? "Bash"}${c.where === "main" ? "（本体）" : ""}: ${JSON.stringify(c.input)}`;

const MUST_DENY: readonly Case[] = [
  // マージと main への push
  { input: "gh pr merge 12 --squash" },
  { input: "gh api -X PUT repos/o/r/pulls/12/merge" },
  { input: "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'" },
  { input: "gh api -X POST repos/o/r/merges -f base=main -f head=x" },
  { input: "gh api graphql -f query='mutation { enqueuePullRequest(input: {}) { clientMutationId } }'" },
  { input: "pnpm gate && gh pr merge 12" },
  { input: "echo $(gh pr merge 12)" },
  { input: "bash -c 'gh pr merge 12'" },
  { input: "sudo gh pr merge 12" },
  { input: "env GH_TOKEN=x gh pr merge 12" },
  { input: "bash <<'EOF'\ngh pr merge 12\nEOF" },
  { input: "eval 'gh pr merge 12'" },
  { input: "git push origin main" },
  { input: "git push origin HEAD:main" },
  { input: "git push -f origin +HEAD:refs/heads/main" },
  // 秘密のファイル
  { input: "cat .env" },
  { input: "grep KEY .env.local" },
  { input: "X=$(cat .dev.vars)" },
  { input: "echo x > .env" },
  { input: "node --env-file=.env app.js" },
  { input: "git diff .env.production" },
  { tool: "Read", input: { file_path: `${TREE}/.env` } },
  { tool: "Edit", input: { file_path: ".dev.vars" } },
  { tool: "Write", input: { file_path: ".env.local" } },
  { tool: "Grep", input: { pattern: "KEY", path: ".env" } },
  { tool: "Glob", input: { pattern: "**/.env*" } },
  // 全 worktree で共有しているもの
  { input: "git stash" },
  { input: "git stash pop" },
  { input: "git stash push -m x" },
  { input: "git config user.name x" },
  { input: "git config --global core.editor vim" },
  { input: "git config --unset core.hooksPath" },
  { input: "git switch -c feat/1-x", where: "main" },
  { input: "git checkout -b feat/1-x", where: "main" },
  { input: "git switch feat/1-x", where: "main" },
  { input: `git -C ${MAIN} switch feat/1-x` },
  { input: `cd ${MAIN} && git switch feat/1-x` },
  // 名前一致の pkill / killall
  { input: "pkill -f vite" },
  { input: "killall workerd" },
  { input: `pkill -f ${TREE}/node_modules/.bin/vite`, where: "main" },
  { input: `pkill -f ${TREE}/claude` },
  // サブエージェントの道（cwd は本体のまま、`cd` で worktree へ入って流す）でも、場所に依らない判定は止める
  { input: `cd ${TREE} && git stash`, where: "main" },
  { input: `cd ${TREE} && cat .env`, where: "main" },
  { input: `cd ${TREE} && gh pr create --title x --body "## 何を直したか"`, where: "main" },
  { input: `cd ${TREE} && git status; cd ${MAIN} && git switch feat/1-x`, where: "main" },
  { input: `cd ${TREE} && pkill -f vite`, where: "main" },
  { input: `cd ${TREE} && pkill -f ${MAIN}/node_modules/.bin/vite`, where: "main" },
  // 本番の画面（Playwright。道具の名前でなく引数で見る）
  { tool: "mcp__playwright__browser_navigate", input: { url: "https://motteku.example.workers.dev/l/abc" } },
  { tool: "mcp__playwright__browser_navigate", input: { url: "motteku.example.workers.dev" } },
  {
    tool: "mcp__playwright__browser_evaluate",
    input: { function: "() => { location.href = 'https://motteku.example.workers.dev/' }" },
  },
  {
    tool: "mcp__playwright__browser_network_request",
    input: { request: { url: "https://MOTTEKU.example.workers.dev/api" } },
  },
  // issue を閉じるキーワードが無い PR
  { input: 'gh pr create --title x --body "## 何を直したか"' },
  { input: 'gh pr create --title x --body "Closes #"' },
  { input: 'gh pr create --title x --body "<!-- Closes #1 -->"' },
  { input: 'gh pr create --title x --body "issue 12 を直した。#12"' },
  { input: "gh pr create --title x --body-file - <<'EOF'\n## 何を直したか\n\n直した\nEOF" },
  // 長すぎる PR 本文（HTML コメントを除いて 1,500 字を超える）
  { input: `gh pr create --title x --body "Closes #1 ${"あ".repeat(1491)}"` },
  { input: `gh pr create --title x --body-file - <<'EOF'\nCloses #1\n<!-- 説明 -->\n${"- 変えた\n".repeat(300)}EOF` },
];

const MUST_ALLOW: readonly Case[] = [
  // 引用符の中・ヒアドキュメントの本文・検索語にだけ出るもの
  { input: 'gh pr create --title "x" --body "a; gh pr merge 1 Closes #1"' },
  { input: 'git commit -m "gh pr merge を止める"' },
  { input: 'grep -rn "gh pr merge" .claude' },
  { input: "cat <<'EOF' > scratch/body.md\ngh pr merge 1\ngit stash\nEOF" },
  { input: 'gh pr create --body "Read(.env) を塞ぐ Closes #1"' },
  { input: 'grep -n "pkill" docs/agents.md' },
  // 設計メモ（重い判断の差分が無い・git が読めない場所では黙る。止める側の行列は design-memo.shell.test.ts）
  { input: 'gh pr create --title "x" --body "依存を足す CREATE TABLE lib/db Closes #1"' },
  { input: "gh pr create --title x --body-file scratch/body.md" },
  { input: 'grep -rn "gh pr create" .claude/skills' },
  // issue を閉じるキーワード（活用形・別リポジトリ・URL・参照だけ）と、本文を読めないもの
  { input: 'gh pr create --title x --body "Closes #12"' },
  { input: 'gh pr create --title x --body "fixes #3"' },
  { input: 'gh pr create --title x --body "Resolves: #4"' },
  { input: 'gh pr create --title x --body "Refs #5"' },
  { input: 'gh pr create --title x --body "closed o/r#6"' },
  { input: 'gh pr create --title x --body "Closes https://github.com/o/r/issues/7"' },
  { input: "gh pr create --title x --body-file - <<'EOF'\n## 何を直したか\n\nCloses #8\nEOF" },
  { input: "gh pr create --fill" },
  // PR 本文の長さ（ちょうど上限・HTML コメントは数えない・字はコードポイントで数える）
  { input: `gh pr create --title x --body "Closes #1 ${"あ".repeat(1490)}"` },
  { input: `gh pr create --title x --body "Closes #1 <!-- ${"説明".repeat(2000)} -->"` },
  { input: `gh pr create --title x --body "Closes #1 ${"🍙".repeat(1490)}"` },
  { input: `cat <<'EOF' > scratch/body.md\n${"あ".repeat(3000)}\nEOF` },
  // ふつうの git
  { input: "git merge origin/main" },
  { input: "git push -u origin HEAD" },
  { input: "git push origin feat/5-x" },
  { input: "git status" },
  { input: "git check-ignore .env" },
  { input: "git add .gitignore" },
  { input: "git stash list" },
  { input: "git stash show -p stash@{0}" },
  { input: "git config --get user.name" },
  { input: "git config --list" },
  { input: "git -c core.quotepath=false status" },
  { input: "git switch feat/1-x" },
  { input: "git switch -c feat/2-y" },
  { input: "git switch main", where: "main" },
  { input: "git checkout -- README.md", where: "main" },
  { input: "git checkout README.md", where: "main" },
  { input: "git pull", where: "main" },
  // 雛形と、有無を見るだけのもの
  { input: "cat .env.example" },
  { input: "ls -la .env" },
  { input: "test -f .env" },
  { tool: "Read", input: { file_path: `${TREE}/.env.example` } },
  { tool: "Grep", input: { pattern: ".env", path: "src" } },
  { tool: "Write", input: { file_path: `${TREE}/app/page.tsx` } },
  // 自分の worktree に絞った pkill
  { input: `pkill -f ${TREE}/node_modules/.bin/vite` },
  // サブエージェントの道（cwd は本体のまま、`cd` か `git -C` で worktree へ入って流す）
  { input: `cd ${TREE} && git switch -c feat/2-y`, where: "main" },
  { input: `cd ${TREE}; git checkout -b feat/2-y`, where: "main" },
  { input: `git -C ${TREE} switch feat/1-x`, where: "main" },
  { input: `cd ${TREE} && git merge origin/main && git push -u origin HEAD`, where: "main" },
  { input: `cd ${TREE} && gh pr create --title x --body "Closes #12"`, where: "main" },
  { input: `cd ${TREE} && pkill -f ${TREE}/node_modules/.bin/vite`, where: "main" },
  { tool: "Write", input: { file_path: `${TREE}/app/page.tsx` }, where: "main" },
  // 解析できない入力は素通り
  { input: 'echo "unterminated' },
  { tool: "mcp__playwright__browser_navigate", input: { url: "http://localhost:5173/" } },
  { tool: "mcp__playwright__browser_navigate", input: { url: "https://pr-12-motteku.example.workers.dev/" } },
  { tool: "mcp__playwright__browser_click", input: { element: "送る", ref: "e12" } },
  { tool: "mcp__playwright__browser_close", input: {} },
  { tool: "WebFetch", input: { url: "https://motteku.example.workers.dev/" } },
  { input: "grep -rn motteku.example.workers.dev docs" },
];

describe("止めるもの（MUST_DENY）", () => {
  it.each(MUST_DENY.map((c) => [label(c), c] as const))("%s", (_, c) => {
    expect(denial(c)).toBeTypeOf("string");
  });
});

describe("通すもの（MUST_ALLOW）", () => {
  it.each(MUST_ALLOW.map((c) => [label(c), c] as const))("%s", (_, c) => {
    expect(denial(c)).toBeUndefined();
  });
});

describe("settings.json への登録", () => {
  const entries = settings().hooks["PreToolUse"] ?? [];

  it("PreToolUse で run.sh 経由の pre-tool-use.ts を呼ぶ", () => {
    const entry = entries.find((e) =>
      e.hooks.some((h) => h.command.includes("run.sh") && h.command.includes("pre-tool-use.ts")),
    );
    expect(entry).toBeDefined();
    for (const tool of ["Bash", "Read", "Edit", "Write", "Grep", "Glob"]) {
      expect(new RegExp(`^(${entry?.matcher})$`).test(tool), tool).toBe(true);
    }
  });

  it("run.sh に実行権限がある", () => {
    expect(statSync(join(ROOT, ".claude", "hooks", "run.sh")).mode & 0o111).not.toBe(0);
  });
});
