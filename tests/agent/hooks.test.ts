/**
 * PreToolUse のフック（.claude/hooks/）が、止めるべきものを止め、止めてはいけないものを通すこと。
 * 判定は同じプロセスで checks を呼んで確かめ、入口（run.sh → pre-tool-use.ts）は何件かを子プロセスで流して確かめる。
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS } from "../../.claude/hooks/checks/index.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { read, ROOT, runHook } from "./helpers.ts";

// 本体のクローン（.git がディレクトリ）と、その中の worktree（.git がファイル）を模した場所。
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
];

const MUST_ALLOW: readonly Case[] = [
  // 引用符の中・ヒアドキュメントの本文・検索語にだけ出るもの
  { input: 'gh pr create --title "x" --body "a; gh pr merge 1"' },
  { input: 'git commit -m "gh pr merge を止める"' },
  { input: 'grep -rn "gh pr merge" .claude' },
  { input: "cat <<'EOF' > scratch/body.md\ngh pr merge 1\ngit stash\nEOF" },
  { input: 'gh pr create --body "Read(.env) を塞ぐ"' },
  { input: 'grep -n "pkill" docs/agents.md' },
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
  // 解析できない入力は素通り
  { input: 'echo "unterminated' },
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

describe("入口（run.sh → pre-tool-use.ts）", () => {
  const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command }, cwd: ROOT });

  it("止めるときは deny だけを返す", () => {
    const { stdout, status } = runHook(bash("gh pr merge 12"));
    expect(status).toBe(0);
    const out = JSON.parse(stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/人/);
  });

  it("止めないときは allow を返さない", () => {
    const { stdout, status } = runHook(bash("git status"));
    expect(status).toBe(0);
    expect(stdout).not.toMatch(/"allow"/);
  });

  it.each([["JSON でない", "not json"], ["空", ""], ["道具名が無い", { tool_input: {} }], ["引用符が閉じていない", bash('echo "x')]])(
    "壊れた入力（%s）は何も出さずに exit 0",
    (_, input) => {
      expect(runHook(input)).toEqual({ stdout: "", status: 0 });
    },
  );

  it("Write で規約の paths に当たると、その規約を載せる", () => {
    const { stdout } = runHook({ tool_name: "Write", tool_input: { file_path: `${ROOT}/.github/workflows/x.yml` }, cwd: ROOT });
    expect(JSON.parse(stdout).hookSpecificOutput.additionalContext).toContain(".claude/rules/workflows.md");
  });

  it("Bash で規約の paths に当たると、セッションで1回だけ載せる", () => {
    const session = `test-${process.pid}-${Date.now()}`;
    const input = { ...bash("sed -n 1,5p .github/workflows/ci.yml"), session_id: session };
    try {
      expect(JSON.parse(runHook(input).stdout).hookSpecificOutput.additionalContext).toContain("workflows.md");
      expect(runHook(input).stdout).toBe("");
    } finally {
      rmSync(join(tmpdir(), `claude-rule-${session}-workflows`), { force: true });
    }
  });
});

describe("settings.json への登録", () => {
  const settings = JSON.parse(read(".claude/settings.json"));
  const entries: { matcher: string; hooks: { command: string }[] }[] = settings.hooks.PreToolUse;

  it("PreToolUse で run.sh 経由の pre-tool-use.ts を呼ぶ", () => {
    const entry = entries.find((e) => e.hooks.some((h) => h.command.includes("run.sh") && h.command.includes("pre-tool-use.ts")));
    expect(entry).toBeDefined();
    for (const tool of ["Bash", "Read", "Edit", "Write", "Grep", "Glob"]) {
      expect(new RegExp(`^(${entry?.matcher})$`).test(tool), tool).toBe(true);
    }
  });

  it("run.sh に実行権限がある", () => {
    expect(statSync(join(ROOT, ".claude", "hooks", "run.sh")).mode & 0o111).not.toBe(0);
  });
});
