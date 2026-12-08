/**
 * PR 前に押す項目を見せるフック（.claude/hooks/notices/verify-before-pr.ts）を、一時リポジトリで回す。
 * このリポジトリ自身の差分には当てない（ブランチの中身で結果が変わるため）。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import {
  hasPressed,
  SECTION,
  sectionOf,
  TEMPLATE,
  verifyBeforePr,
} from "../../.claude/hooks/notices/verify-before-pr.ts";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { hookOutput, read, runHook } from "./helpers.ts";

const REPO = realpathSync(mkdtempSync(join(tmpdir(), "motteku-verify-pr-")));
const marks: string[] = [];
afterAll(() => {
  rmSync(REPO, { recursive: true, force: true });
  for (const s of marks) rmSync(join(tmpdir(), `claude-rule-${s}-verify-before-pr`), { force: true });
});

function git(...args: string[]): string {
  return execFileSync("git", ["-C", REPO, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
  }).trim();
}

function put(rel: string, text: string): void {
  mkdirSync(join(REPO, rel, ".."), { recursive: true });
  writeFileSync(join(REPO, rel), text);
}

const ITEM = "- [ ] 送るところまで押した";

beforeAll(() => {
  execFileSync("git", ["init", "-q", "-b", "main", REPO], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
  put(TEMPLATE, `## 何を直したか\n\n${SECTION}\n\n${ITEM}\n\n押した操作: <!-- 1行 -->\n\n## 次の節\n\n別の話\n`);
  put("app/page.tsx", "export const a = 1;\n");
  git("add", ".");
  git("commit", "-q", "-m", "init");
  git("update-ref", "refs/remotes/origin/main", "main");
});

let branches = 0;
function branch(label: string, files: readonly string[]): void {
  const name = `b${++branches}`;
  git("switch", "-q", "-C", name, "main");
  for (const f of files) put(f, `export const b = "${label}";\n`);
  git("add", ".");
  git("commit", "-q", "-m", label);
}

let n = 0;
function notice(command: string, sessionId?: string): string | undefined {
  const session = sessionId ?? `verify-${process.pid}-${Date.now()}-${++n}`;
  marks.push(session);
  return verifyBeforePr({ commands: commandsOf(command) ?? [], cwd: REPO, sessionId: session });
}

const CREATE = 'gh pr create --base main --title t --body "Closes #1"';

describe("見せるもの（MUST_SHOW）", () => {
  it.each([
    ["app/ を触った", ["app/page.tsx"]],
    ["components/ を触った", ["components/Button.tsx"]],
    ["画面とテストの両方を触った", ["components/Button.tsx", "components/Button.test.tsx"]],
  ])("%s: テンプレートの節を読んで見せる", (name, files) => {
    branch(`show-${name}`, files);
    const text = notice(CREATE);
    expect(text).toContain(ITEM);
    expect(text).not.toContain("別の話");
  });

  it("本文の渡し方が違っても見せる（--body-file・ヒアドキュメント・cd の後ろ）", () => {
    branch("show-forms", ["app/page.tsx"]);
    put("body.md", "Closes #1\n");
    expect(notice("gh pr create --body-file body.md")).toContain(ITEM);
    expect(notice("gh pr create --body-file - <<'EOF'\nCloses #1\nEOF")).toContain(ITEM);
    expect(notice(`cd ${REPO} && ${CREATE}`)).toContain(ITEM);
  });

  it("テンプレートの空欄を写しただけの本文では黙らない", () => {
    branch("show-empty", ["app/page.tsx"]);
    expect(notice('gh pr create --body "押した操作: <!-- 1行 -->"')).toContain(ITEM);
    expect(notice('gh pr create --body "押した操作:\n\nCloses #1"')).toContain(ITEM);
  });

  it("比べる先（origin/<base>）が無ければ見せる側に倒す", () => {
    branch("show-unknown", ["docs/a.md"]);
    expect(notice('gh pr create --base nothing --body "x"')).toContain("origin/nothing");
  });

  it("ローカルの main が進んでいても origin/main と比べる", () => {
    git("switch", "-q", "-C", "moved", "main");
    put("app/page.tsx", "export const a = 2;\n");
    git("add", ".");
    git("commit", "-q", "-m", "screen");
    const before = git("rev-parse", "main");
    git("branch", "-f", "main", "moved");
    try {
      expect(notice(CREATE)).toContain("app/page.tsx");
    } finally {
      git("branch", "-f", "main", before);
    }
  });
});

describe("黙るもの（MUST_SILENT）", () => {
  it("画面以外だけ・テストだけの変更", () => {
    branch("silent-docs", ["docs/a.md", "lib/x.ts"]);
    expect(notice(CREATE)).toBeUndefined();
    branch("silent-test", ["components/Button.test.tsx", "app/page.test.ts"]);
    expect(notice(CREATE)).toBeUndefined();
  });

  it("本文に押した操作が書いてある（--body・--body-file）", () => {
    branch("silent-pressed", ["app/page.tsx"]);
    expect(notice('gh pr create --body "押した操作: トップで作る→幹事の画面が開く"')).toBeUndefined();
    put("pressed.md", "## 画面を変えたとき\n\n押した操作： 作る→開き直しても残る\n");
    expect(notice("gh pr create --body-file pressed.md")).toBeUndefined();
  });

  it("PR を作らないコマンド・引用符やヒアドキュメントの中に出るだけ", () => {
    branch("silent-other", ["app/page.tsx"]);
    for (const command of [
      "gh pr view 1",
      "gh pr edit 1 --body x",
      "grep -n 'gh pr create' docs/a.md",
      'echo "gh pr create --body x"',
      "cat > docs/a.md <<'EOF'\ngh pr create --body x\nEOF",
      "git status",
    ])
      expect(notice(command), command).toBeUndefined();
  });

  it("同じセッションで2回目", () => {
    branch("silent-twice", ["app/page.tsx"]);
    const session = `verify-twice-${process.pid}-${Date.now()}`;
    expect(notice(CREATE, session)).toContain(ITEM);
    expect(notice(CREATE, session)).toBeUndefined();
  });
});

describe("読み取り", () => {
  it("印は後ろに何か書いてあるときだけ", () => {
    expect(hasPressed("押した操作: 作る")).toBe(true);
    expect(hasPressed("- 押した操作：作る")).toBe(true);
    expect(hasPressed("押した操作:\n\n## 次")).toBe(false);
    expect(hasPressed("<!-- 回したコマンドと、押した操作: x -->")).toBe(false);
  });

  it("このリポジトリの PR テンプレートに節と欄がある", () => {
    const section = sectionOf(read(TEMPLATE), SECTION);
    expect(section).toContain("- [ ]");
    expect(section).toContain("押した操作:");
    expect(hasPressed(read(TEMPLATE))).toBe(false);
  });
});

describe("入口（run.sh → pre-tool-use.ts）", () => {
  it("止めずに additionalContext で見せる（permissionDecision を返さない）", () => {
    branch("entry", ["app/page.tsx"]);
    const session = `verify-entry-${process.pid}-${Date.now()}`;
    marks.push(session);
    const { stdout, status } = runHook({
      tool_name: "Bash",
      tool_input: { command: CREATE },
      cwd: REPO,
      session_id: session,
    });
    expect(status).toBe(0);
    const out = hookOutput(stdout).hookSpecificOutput;
    expect(out?.additionalContext).toContain(ITEM);
    expect(out?.permissionDecision).toBeUndefined();
  });
});
