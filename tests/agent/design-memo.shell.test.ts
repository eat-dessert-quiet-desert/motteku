/**
 * 設計メモのフック（.claude/hooks/checks/design-memo.ts）を、一時リポジトリで「重い判断 × リンクあり／なし」の行列で回す。
 * このリポジトリ自身の差分には当てない（ブランチの中身で結果が変わるため）。読み取りの細部は design-memo.test.ts。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { designMemoCheck } from "../../.claude/hooks/checks/design-memo.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { hookOutput, runHook } from "./helpers.ts";

const REPO = realpathSync(mkdtempSync(join(tmpdir(), "motteku-design-memo-")));
afterAll(() => rmSync(REPO, { recursive: true, force: true }));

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

const pkg = (deps: Record<string, string>) => JSON.stringify({ name: "x", dependencies: deps }, null, 2) + "\n";

beforeAll(() => {
  execFileSync("git", ["init", "-q", "-b", "main", REPO], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
  put("package.json", pkg({ a: "1.0.0" }));
  put("migrations/0001.sql", "CREATE TABLE items (id TEXT);\n");
  put("lib/time.ts", "export const x = 1;\n");
  put("lib/eslint/rule.ts", "export const y = 1;\n");
  git("add", ".");
  git("commit", "-q", "-m", "init");
  // 向け先は origin/main を見る。bare を立てずに ref だけ作る。
  git("update-ref", "refs/remotes/origin/main", "main");
});

/** `main` から切ったブランチに1つ変更を積む。 */
function branch(name: string, change: () => void, message = name): void {
  git("switch", "-q", "-C", name, "main");
  change();
  git("add", ".");
  git("commit", "-q", "-m", message);
}

const LINK = "https://github.com/o/r/issues/1#issuecomment-123";

function denial(command: string): string | undefined {
  return designMemoCheck({ tool: "Bash", toolInput: { command }, cwd: REPO, commands: commandsOf(command, REPO) });
}

const HEAVY: readonly (readonly [string, () => void])[] = [
  ["新しい依存", () => put("package.json", pkg({ a: "1.0.0", b: "2.0.0" }))],
  ["新しいテーブル", () => put("migrations/0002.sql", "CREATE TABLE answers (id TEXT);\n")],
  ["新しい層", () => put("lib/db/index.ts", "export const z = 1;\n")],
];

const LIGHT: readonly (readonly [string, () => void])[] = [
  ["依存の版を上げただけ", () => put("package.json", pkg({ a: "1.1.0" }))],
  ["既存の層にファイルを足した", () => put("lib/eslint/other.ts", "export const w = 1;\n")],
  ["テーブルを変えただけ", () => put("migrations/0002.sql", "ALTER TABLE items ADD COLUMN n INTEGER;\n")],
];

describe("重い判断を含む PR", () => {
  it.each(HEAVY)("%s: リンクが無ければ止め、あれば通す", (name, change) => {
    branch(`heavy-${name}`, change);
    expect(denial('gh pr create --title t --body "Closes #1"')).toContain(name);
    expect(denial(`gh pr create --title t --body "設計メモ: ${LINK}"`)).toBeUndefined();
  });

  it("--fill はコミットのメッセージを本文として読む", () => {
    branch("fill-without", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial("gh pr create --fill")).toBeTypeOf("string");
    branch("fill-with", HEAVY[0]?.[1] ?? (() => undefined), `依存を足す\n\n${LINK}`);
    expect(denial("gh pr create --fill")).toBeUndefined();
  });
});

describe("黙って通すもの", () => {
  it.each(LIGHT)("%s", (name, change) => {
    branch(`light-${name}`, change);
    expect(denial('gh pr create --title t --body "Closes #1"')).toBeUndefined();
  });

  it("比べる先が無い・本文が読めないときは素通り", () => {
    branch("unknown", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial('gh pr create --base nothing --body "x"')).toBeUndefined();
    expect(denial("gh pr create --body-file missing.md")).toBeUndefined();
  });

  it("gh pr create でなければ git を見ない", () => {
    branch("other", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial("gh pr view 1")).toBeUndefined();
  });
});

describe("入口（run.sh → pre-tool-use.ts）", () => {
  it("一時リポジトリの cwd で止める", () => {
    branch("entry", HEAVY[2]?.[1] ?? (() => undefined));
    const { stdout, status } = runHook({
      tool_name: "Bash",
      tool_input: { command: 'gh pr create --title t --body "Closes #1"' },
      cwd: REPO,
    });
    expect(status).toBe(0);
    expect(hookOutput(stdout).hookSpecificOutput?.permissionDecisionReason).toContain("lib/db");
  });
});
